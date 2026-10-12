import { putEvent, putEmail } from "@/lib/outbox";
import { escapeHtml } from "@/features/automations/template";
// src/features/invoices/service.ts
import type { InvoiceStatus } from "@prisma/client";
import { prisma, withTenant } from "@/lib/db";
import { assertCan } from "@/lib/permissions";
import { audit } from "@/lib/audit";
import { getConfig } from "@/lib/config";
import { withIdempotency } from "@/lib/idempotency";
import { computeTotals, formatInvoiceNumber, formatMoney } from "@/lib/money";
import { conflict, notFound } from "@/lib/errors";
import { type AutomationEvent } from "@/lib/queue";
import { invoiceEvent } from "@/features/automations/events";
import { renderInvoicePdf } from "@/lib/pdf";
import { cursorArgs, toPage, type PageQuery } from "@/lib/pagination";
import { issuePortalLink } from "@/features/portal/service";
import type { CreateInvoiceInput } from "@/features/invoices/schemas";
import type { Page, WorkspaceContext } from "@/types";

// Type alias (not interface) so it is assignable to Prisma's JSON input type for idempotent replay.
export type CreatedInvoice = {
  id: string;
  number: string;
  totalCents: number;
  status: InvoiceStatus;
};

export interface InvoiceListItem {
  id: string;
  number: string;
  status: InvoiceStatus;
  clientName: string;
  totalCents: number;
  currency: string;
  dueDate: Date;
}

export interface InvoiceDetail extends InvoiceListItem {
  issueDate: Date;
  subtotalCents: number;
  taxCents: number;
  notes: string | null;
  items: {
    id: string;
    description: string;
    quantity: number;
    unitPriceCents: number;
    taxRateBps: number;
  }[];
  paidCents: number;
}

export async function createInvoice(
  ctx: WorkspaceContext,
  input: CreateInvoiceInput,
  idempotencyKey?: string,
): Promise<CreatedInvoice> {
  assertCan(ctx, "invoice:write");
  return withTenant(ctx, (tx) =>
    withIdempotency<CreatedInvoice>(
      tx,
      ctx,
      idempotencyKey,
      input,
      async () => {
        const client = await tx.client.findFirst({
          where: {
            id: input.clientId,
            workspaceId: ctx.workspaceId,
            deletedAt: null,
          },
        });
        if (!client) throw notFound("Client");

        // Atomic increment inside the same transaction = gap-free, race-free numbering per workspace.
        const { invoiceCounter } = await tx.workspace.update({
          where: { id: ctx.workspaceId },
          data: { invoiceCounter: { increment: 1 } },
          select: { invoiceCounter: true },
        });

        const totals = computeTotals(input.items);
        const invoice = await tx.invoice.create({
          data: {
            workspaceId: ctx.workspaceId,
            clientId: client.id,
            number: formatInvoiceNumber(invoiceCounter),
            currency: client.currency,
            dueDate: input.dueDate,
            notes: input.notes,
            ...totals,
            items: {
              create: input.items.map((i) => ({
                workspaceId: ctx.workspaceId,
                description: i.description,
                quantity: i.quantity,
                unitPriceCents: i.unitPriceCents,
                taxRateBps: i.taxRateBps,
              })),
            },
          },
        });
        await audit(tx, ctx, "invoice.create", "Invoice", invoice.id, {
          totalCents: totals.totalCents,
        });
        return {
          id: invoice.id,
          number: invoice.number,
          totalCents: invoice.totalCents,
          status: invoice.status,
        };
      },
    ),
  );
}

export async function listInvoices(
  ctx: WorkspaceContext,
  query: PageQuery,
  status?: InvoiceStatus,
): Promise<Page<InvoiceListItem>> {
  assertCan(ctx, "invoice:read");
  return withTenant(ctx, async (tx) => {
    const rows = await tx.invoice.findMany({
      where: {
        workspaceId: ctx.workspaceId,
        deletedAt: null,
        ...(status ? { status } : {}),
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      include: { client: { select: { name: true } } },
      ...cursorArgs(query.cursor, query.limit),
    });
    const page = toPage(rows, query.limit);
    return {
      nextCursor: page.nextCursor,
      items: page.items.map((i) => ({
        id: i.id,
        number: i.number,
        status: i.status,
        clientName: i.client.name,
        totalCents: i.totalCents,
        currency: i.currency,
        dueDate: i.dueDate,
      })),
    };
  });
}

export async function getInvoice(
  ctx: WorkspaceContext,
  id: string,
): Promise<InvoiceDetail> {
  assertCan(ctx, "invoice:read");
  return withTenant(ctx, async (tx) => {
    const i = await tx.invoice.findFirst({
      where: { id, workspaceId: ctx.workspaceId, deletedAt: null },
      include: {
        client: { select: { name: true } },
        items: true,
        payments: { where: { status: "SUCCEEDED" } },
      },
    });
    if (!i) throw notFound("Invoice");
    return {
      id: i.id,
      number: i.number,
      status: i.status,
      clientName: i.client.name,
      totalCents: i.totalCents,
      currency: i.currency,
      dueDate: i.dueDate,
      issueDate: i.issueDate,
      subtotalCents: i.subtotalCents,
      taxCents: i.taxCents,
      notes: i.notes,
      items: i.items.map((it) => ({
        id: it.id,
        description: it.description,
        quantity: it.quantity,
        unitPriceCents: it.unitPriceCents,
        taxRateBps: it.taxRateBps,
      })),
      paidCents: i.payments.reduce((sum, p) => sum + p.amountCents, 0),
    };
  });
}

/** DRAFT -> SENT, mint a portal link, and queue the email (sent by the worker, with retries). */
export async function sendInvoice(
  ctx: WorkspaceContext,
  id: string,
): Promise<void> {
  assertCan(ctx, "invoice:write");
  await withTenant(ctx, async (tx) => {
    const invoice = await tx.invoice.findFirst({
      where: { id, deletedAt: null },
      include: { client: true, workspace: { select: { name: true } } },
    });
    if (!invoice) throw notFound("Invoice");
    if (["PAID", "VOID"].includes(invoice.status))
      throw conflict("Invoice cannot be sent");
    await tx.invoice.update({
      where: { id },
      data: {
        status: invoice.status === "DRAFT" ? "SENT" : invoice.status,
        sentAt: new Date(),
      },
    });
    const token = await issuePortalLink(ctx.workspaceId, invoice.clientId, tx);
    const link = `${getConfig().APP_URL}/portal/${token}`;
    await putEmail(
      ctx.workspaceId,
      {
        to: invoice.client.billingEmail,
        subject:
          `Invoice ${invoice.number} from ${invoice.workspace.name}`.replace(
            /[\r\n]/g,
            " ",
          ),
        html: `<p>Hi ${escapeHtml(invoice.client.name)},</p><p>Invoice ${invoice.number} for ${formatMoney(invoice.totalCents, invoice.currency)} is ready.</p><p><a href="${link}">View and pay</a></p>`,
      },
      tx,
    );
    await audit(tx, ctx, "invoice.send", "Invoice", id);
  });
}

export async function voidInvoice(
  ctx: WorkspaceContext,
  id: string,
): Promise<void> {
  assertCan(ctx, "invoice:write");
  await withTenant(ctx, async (tx) => {
    const { count } = await tx.invoice.updateMany({
      where: {
        id,
        workspaceId: ctx.workspaceId,
        status: { in: ["DRAFT", "SENT", "VIEWED", "OVERDUE"] },
      },
      data: { status: "VOID" },
    });
    if (count === 0) throw conflict("Invoice not found or cannot be voided");
    await audit(tx, ctx, "invoice.void", "Invoice", id);
  });
}

export interface StripePaymentInput {
  workspaceId: string;
  invoiceId: string;
  paymentIntentId: string;
  amountCents: number;
  currency: string;
}

/**
 * Called from the verified Stripe webhook. Idempotent: the unique stripePaymentIntentId means
 * a replayed or retried event cannot double-count a payment.
 */
export async function recordStripePayment(
  input: StripePaymentInput,
): Promise<void> {
  const ctx: WorkspaceContext = {
    workspaceId: input.workspaceId,
    userId: "system:stripe",
    role: "OWNER",
  };
  await withTenant(ctx, async (tx): Promise<AutomationEvent | null> => {
    await tx.$queryRaw`SELECT id FROM "Invoice" WHERE id = ${input.invoiceId} FOR UPDATE`;
    const invoice = await tx.invoice.findFirst({
      where: { id: input.invoiceId, workspaceId: input.workspaceId },
      include: { client: true, workspace: { select: { name: true } } },
    });
    if (!invoice) throw notFound("Invoice");

    if (
      input.currency.toUpperCase() !== invoice.currency ||
      !Number.isSafeInteger(input.amountCents) ||
      input.amountCents <= 0
    )
      throw conflict("Payment currency or amount mismatch");
    const already = await tx.payment.findUnique({
      where: { stripePaymentIntentId: input.paymentIntentId },
    });
    if (already) return null;

    await tx.payment.create({
      data: {
        workspaceId: input.workspaceId,
        invoiceId: invoice.id,
        stripePaymentIntentId: input.paymentIntentId,
        amountCents: input.amountCents,
        status: "SUCCEEDED",
      },
    });
    const paid = await tx.payment.aggregate({
      where: { invoiceId: invoice.id, status: "SUCCEEDED" },
      _sum: { amountCents: true },
    });
    let event: AutomationEvent | null = null;
    if ((paid._sum.amountCents ?? 0) >= invoice.totalCents) {
      await tx.invoice.update({
        where: { id: invoice.id },
        data: { status: "PAID", paidAt: new Date() },
      });
      event = invoiceEvent("INVOICE_PAID", {
        workspaceId: input.workspaceId,
        workspaceName: invoice.workspace.name,
        clientName: invoice.client.name,
        clientEmail: invoice.client.billingEmail,
        currency: invoice.currency,
        totalCents: invoice.totalCents,
        invoiceId: invoice.id,
        number: invoice.number,
        dueDate: invoice.dueDate,
      });
    }
    await audit(tx, ctx, "invoice.payment", "Invoice", invoice.id, {
      amountCents: input.amountCents,
    });
    if (event) await putEvent(tx, event);
    return event;
  });
  // Queued after commit: automations never see a payment that was rolled back.
}

/** Worker job: flips SENT/VIEWED invoices past their due date to OVERDUE, per workspace, and fires automations. */
export async function markOverdueInvoices(
  now: Date = new Date(),
): Promise<number> {
  const workspaces = await prisma.workspace.findMany({ select: { id: true } });
  let total = 0;
  for (const ws of workspaces) {
    const ctx: WorkspaceContext = {
      workspaceId: ws.id,
      userId: "system:worker",
      role: "OWNER",
    };
    const events = await withTenant(
      ctx,
      async (tx): Promise<AutomationEvent[]> => {
        const due = await tx.invoice.findMany({
          where: {
            workspaceId: ws.id,
            status: { in: ["SENT", "VIEWED"] },
            dueDate: { lt: now },
            deletedAt: null,
          },
          include: { client: true, workspace: { select: { name: true } } },
        });
        if (due.length === 0) return [];
        await tx.invoice.updateMany({
          where: {
            workspaceId: ws.id,
            id: { in: due.map((i) => i.id) },
            status: { in: ["SENT", "VIEWED"] },
          },
          data: { status: "OVERDUE" },
        });
        // Re-read so an invoice paid between the two queries does not trigger a reminder.
        const flipped = await tx.invoice.findMany({
          where: {
            workspaceId: ws.id,
            id: { in: due.map((i) => i.id) },
            status: "OVERDUE",
          },
          select: { id: true },
        });
        const flippedIds = new Set(flipped.map((f) => f.id));
        const emitted = due
          .filter((i) => flippedIds.has(i.id))
          .map((i) =>
            invoiceEvent("INVOICE_OVERDUE", {
              workspaceId: ws.id,
              workspaceName: i.workspace.name,
              clientName: i.client.name,
              clientEmail: i.client.billingEmail,
              currency: i.currency,
              totalCents: i.totalCents,
              invoiceId: i.id,
              number: i.number,
              dueDate: i.dueDate,
            }),
          );
        for (const event of emitted) await putEvent(tx, event);
        return emitted;
      },
    );
    total += events.length;
  }
  return total;
}

export async function getInvoicePdf(
  ctx: WorkspaceContext,
  id: string,
): Promise<{ filename: string; bytes: Uint8Array }> {
  const invoice = await getInvoice(ctx, id);
  const workspace = await prisma.workspace.findUnique({
    where: { id: ctx.workspaceId },
    select: { name: true },
  });
  const bytes = await renderInvoicePdf({
    number: invoice.number,
    currency: invoice.currency,
    issueDate: invoice.issueDate,
    dueDate: invoice.dueDate,
    clientName: invoice.clientName,
    workspaceName: workspace?.name ?? "ClientFlow",
    subtotalCents: invoice.subtotalCents,
    taxCents: invoice.taxCents,
    totalCents: invoice.totalCents,
    items: invoice.items,
  });
  return { filename: `${invoice.number}.pdf`, bytes };
}
