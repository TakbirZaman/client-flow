// src/features/ai/service.ts
import { z } from "zod";
import { prisma, withTenant } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertCan } from "@/lib/permissions";
import { complete, type ModelTier } from "@/lib/ai";
import { AppError, conflict, notFound } from "@/lib/errors";
import { formatMoney } from "@/lib/money";
import { putEmail } from "@/lib/outbox";
import { getConfig } from "@/lib/config";
import { assertCanUseAi, recordUsage } from "@/features/ai/guard";
import {
  buildProposalPrompt,
  buildReminderPrompt,
  buildStatusUpdatePrompt,
  extractJson,
  suggestTone,
  type Prompt,
  type ReminderTone,
} from "@/features/ai/prompts";
import { renderBodyHtml } from "@/features/automations/template";
import { issuePortalLink } from "@/features/portal/service";
import { sectionSchema } from "@/features/proposals/schemas";
import type { WorkspaceContext } from "@/types";

const MAX_DRAFT_CHARS = 4000;

async function runModel(
  ctx: WorkspaceContext,
  feature: string,
  tier: ModelTier,
  prompt: Prompt,
  maxTokens: number,
): Promise<string> {
  await assertCanUseAi(ctx);
  const result = await complete({
    tier,
    system: prompt.system,
    user: prompt.user,
    maxTokens,
  });
  await recordUsage(ctx, feature, result);
  return result.text;
}

// ---------------- proposal drafter ----------------

export const draftProposalInputSchema = z.object({
  brief: z
    .string()
    .trim()
    .min(20, "Add a few more details about the project")
    .max(4000),
  services: z.string().trim().max(1000).default(""),
});

const proposalDraftSchema = z.object({
  title: z.string().trim().min(1).max(160),
  sections: z.array(sectionSchema).min(1).max(8),
});
export type ProposalDraft = z.infer<typeof proposalDraftSchema>;

export async function draftProposal(
  ctx: WorkspaceContext,
  raw: unknown,
): Promise<ProposalDraft> {
  assertCan(ctx, "proposal:write");
  const input = draftProposalInputSchema.parse(raw);

  const { workspace, past } = await withTenant(ctx, async (tx) => {
    const ws = await prisma.workspace.findUniqueOrThrow({
      where: { id: ctx.workspaceId },
      select: { name: true },
    });
    const recent = await tx.proposal.findMany({
      where: { workspaceId: ctx.workspaceId },
      orderBy: { createdAt: "desc" },
      take: 2,
      select: { contentJson: true },
    });
    return { workspace: ws, past: recent };
  });

  // Only headings and a short snippet of the workspace's own past proposals: enough for
  // structure and tone, little room for client-specific details to leak.
  const pastProposals = past.flatMap((p) => {
    const parsed = z
      .object({ sections: z.array(sectionSchema) })
      .safeParse(p.contentJson);
    return parsed.success
      ? parsed.data.sections
          .slice(0, 6)
          .map((s) => ({ heading: s.heading, snippet: s.body.slice(0, 120) }))
      : [];
  });

  const text = await runModel(
    ctx,
    "proposal_drafter",
    "quality",
    buildProposalPrompt({
      workspaceName: workspace.name,
      ...input,
      pastProposals,
    }),
    2000,
  );
  const parsed = proposalDraftSchema.safeParse(extractJson(text));
  if (!parsed.success)
    throw new AppError(
      "INTERNAL",
      "The AI returned an unexpected format. Please try again.",
      502,
    );
  return parsed.data;
}

// ---------------- status update writer ----------------

const PERIOD_DAYS = 14;

export async function draftStatusUpdate(
  ctx: WorkspaceContext,
  projectId: string,
): Promise<{ text: string }> {
  assertCan(ctx, "project:read");
  const since = new Date(Date.now() - PERIOD_DAYS * 86_400_000);

  const data = await withTenant(ctx, async (tx) => {
    const project = await tx.project.findFirst({
      where: { id: projectId, workspaceId: ctx.workspaceId, deletedAt: null },
      include: {
        client: { select: { name: true } },
        workspace: { select: { name: true } },
        tasks: { orderBy: { updatedAt: "desc" }, take: 60 },
      },
    });
    if (!project) throw notFound("Project");
    const time = await tx.timeEntry.aggregate({
      where: {
        workspaceId: ctx.workspaceId,
        startedAt: { gte: since },
        task: { projectId },
      },
      _sum: { durationSec: true },
    });
    return { project, seconds: time._sum.durationSec ?? 0 };
  });

  const titles = (status: string, recentOnly: boolean): string[] =>
    data.project.tasks
      .filter(
        (t) => t.status === status && (!recentOnly || t.updatedAt >= since),
      )
      .slice(0, 15)
      .map((t) => t.title);

  const text = await runModel(
    ctx,
    "status_update",
    "fast",
    buildStatusUpdatePrompt({
      workspaceName: data.project.workspace.name,
      clientName: data.project.client.name,
      projectName: data.project.name,
      periodDays: PERIOD_DAYS,
      completed: titles("DONE", true),
      inProgress: titles("IN_PROGRESS", false),
      upcoming: titles("TODO", false).slice(0, 5),
      hours: Math.round((data.seconds / 3600) * 10) / 10,
    }),
    500,
  );
  return { text: text.slice(0, MAX_DRAFT_CHARS) };
}

export const approvedTextSchema = z
  .string()
  .trim()
  .min(10, "The message is too short")
  .max(MAX_DRAFT_CHARS);

/** Human-approved send. The text is whatever the person reviewed and edited, not the raw AI output. */
export async function sendStatusUpdate(
  ctx: WorkspaceContext,
  projectId: string,
  rawText: string,
): Promise<void> {
  assertCan(ctx, "project:write");
  const text = approvedTextSchema.parse(rawText);
  await withTenant(ctx, async (tx) => {
    const p = await tx.project.findFirst({
      where: { id: projectId, workspaceId: ctx.workspaceId, deletedAt: null },
      include: {
        client: { select: { billingEmail: true } },
        workspace: { select: { name: true } },
      },
    });
    if (!p) throw notFound("Project");
    await audit(tx, ctx, "project.status_update_sent", "Project", p.id);
    await putEmail(
      ctx.workspaceId,
      {
        to: p.client.billingEmail,
        subject: `Project update: ${p.name}`.replace(/[\r\n]+/g, " "),
        html: renderBodyHtml(text, {}),
      },
      tx,
    );
  });
}

// ---------------- smart reminders ----------------

export async function draftInvoiceReminder(
  ctx: WorkspaceContext,
  invoiceId: string,
  toneInput?: string,
): Promise<{ text: string; tone: ReminderTone }> {
  assertCan(ctx, "invoice:write");
  const invoice = await withTenant(ctx, (tx) =>
    tx.invoice.findFirst({
      where: { id: invoiceId, workspaceId: ctx.workspaceId, deletedAt: null },
      include: {
        client: { select: { name: true } },
        workspace: { select: { name: true } },
      },
    }),
  );
  if (!invoice) throw notFound("Invoice");
  if (
    invoice.status === "PAID" ||
    invoice.status === "VOID" ||
    invoice.status === "DRAFT"
  ) {
    throw conflict("Reminders can only be drafted for sent, unpaid invoices");
  }

  const daysOverdue = Math.floor(
    (Date.now() - invoice.dueDate.getTime()) / 86_400_000,
  );
  const toneParsed = z.enum(["polite", "firm", "final"]).safeParse(toneInput);
  const tone: ReminderTone = toneParsed.success
    ? toneParsed.data
    : suggestTone(daysOverdue);

  const text = await runModel(
    ctx,
    "invoice_reminder",
    "fast",
    buildReminderPrompt({
      workspaceName: invoice.workspace.name,
      clientName: invoice.client.name,
      invoiceNumber: invoice.number,
      amount: formatMoney(invoice.totalCents, invoice.currency),
      dueDate: invoice.dueDate.toISOString().slice(0, 10),
      daysOverdue,
      tone,
    }),
    400,
  );
  return { text: text.slice(0, MAX_DRAFT_CHARS), tone };
}

/** Human-approved send. The pay link is added by the server, never by the model. */
export async function sendInvoiceReminder(
  ctx: WorkspaceContext,
  invoiceId: string,
  rawText: string,
): Promise<void> {
  assertCan(ctx, "invoice:write");
  const text = approvedTextSchema.parse(rawText);
  await withTenant(ctx, async (tx) => {
    const i = await tx.invoice.findFirst({
      where: {
        id: invoiceId,
        workspaceId: ctx.workspaceId,
        deletedAt: null,
        status: { in: ["SENT", "VIEWED", "OVERDUE"] },
      },
      include: { client: { select: { billingEmail: true } } },
    });
    if (!i) throw conflict("Invoice not found or no longer awaiting payment");
    const token = await issuePortalLink(ctx.workspaceId, i.clientId, tx);
    const link = `${getConfig().APP_URL}/portal/${token}`;
    await putEmail(
      ctx.workspaceId,
      {
        to: i.client.billingEmail,
        subject: `Reminder: invoice ${i.number}`,
        html: `${renderBodyHtml(text, {})}<p><a href="${link}">View and pay invoice ${i.number}</a></p>`,
      },
      tx,
    );
    await audit(tx, ctx, "invoice.reminder_sent", "Invoice", i.id);
  });
}
