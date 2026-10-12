import { putEvent, putEmail } from "@/lib/outbox";
import { escapeHtml } from "@/features/automations/template";
// src/features/proposals/service.ts
import type { Prisma, ProposalStatus } from "@prisma/client";
import { prisma, withTenant } from "@/lib/db";
import { assertCan } from "@/lib/permissions";
import { audit } from "@/lib/audit";
import { getConfig } from "@/lib/config";
import { randomToken, sha256 } from "@/lib/crypto";
import { computeTotals, formatMoney } from "@/lib/money";
import { conflict, notFound } from "@/lib/errors";
import { type AutomationEvent } from "@/lib/queue";
import { proposalAcceptedEvent } from "@/features/automations/events";
import { renderContractPdf } from "@/lib/pdf";
import { cursorArgs, toPage, type PageQuery } from "@/lib/pagination";
import { createInvoice } from "@/features/invoices/service";
import { proposalDigest } from "@/features/proposals/digest";
import {
  proposalContentSchema,
  type CreateProposalInput,
  type ProposalContent,
  type SignInput,
} from "@/features/proposals/schemas";
import type { Page, WorkspaceContext } from "@/types";

const LINK_TTL_MS = 14 * 24 * 60 * 60 * 1000;

export interface ProposalListItem {
  id: string;
  title: string;
  status: ProposalStatus;
  clientName: string;
  totalCents: number;
  currency: string;
  createdAt: Date;
}

export interface ContractInfo {
  signedAt: Date;
  signerName: string;
  signerEmail: string;
  documentHash: string;
}

export interface ProposalDetail extends ProposalListItem {
  content: ProposalContent;
  contract: ContractInfo | null;
}

function toContract(
  c: {
    signedAt: Date | null;
    signerName: string | null;
    signerEmail: string | null;
    documentHash: string | null;
  } | null,
): ContractInfo | null {
  if (!c?.signedAt || !c.signerName || !c.signerEmail || !c.documentHash)
    return null;
  return {
    signedAt: c.signedAt,
    signerName: c.signerName,
    signerEmail: c.signerEmail,
    documentHash: c.documentHash,
  };
}

export async function createProposal(
  ctx: WorkspaceContext,
  input: CreateProposalInput,
): Promise<{ id: string }> {
  assertCan(ctx, "proposal:write");
  return withTenant(ctx, async (tx) => {
    const client = await tx.client.findFirst({
      where: {
        id: input.clientId,
        workspaceId: ctx.workspaceId,
        deletedAt: null,
      },
    });
    if (!client) throw notFound("Client");
    const content: ProposalContent = {
      sections: input.sections,
      items: input.items,
    };
    const proposal = await tx.proposal.create({
      data: {
        workspaceId: ctx.workspaceId,
        clientId: client.id,
        title: input.title,
        currency: client.currency,
        totalCents: computeTotals(input.items).totalCents,
        contentJson: content as Prisma.InputJsonValue,
      },
    });
    await audit(tx, ctx, "proposal.create", "Proposal", proposal.id);
    return { id: proposal.id };
  });
}

export async function listProposals(
  ctx: WorkspaceContext,
  query: PageQuery,
): Promise<Page<ProposalListItem>> {
  assertCan(ctx, "proposal:read");
  return withTenant(ctx, async (tx) => {
    const rows = await tx.proposal.findMany({
      where: { workspaceId: ctx.workspaceId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      include: { client: { select: { name: true } } },
      ...cursorArgs(query.cursor, query.limit),
    });
    const page = toPage(rows, query.limit);
    return {
      nextCursor: page.nextCursor,
      items: page.items.map((p) => ({
        id: p.id,
        title: p.title,
        status: p.status,
        clientName: p.client.name,
        totalCents: p.totalCents,
        currency: p.currency,
        createdAt: p.createdAt,
      })),
    };
  });
}

export async function getProposal(
  ctx: WorkspaceContext,
  id: string,
): Promise<ProposalDetail> {
  assertCan(ctx, "proposal:read");
  return withTenant(ctx, async (tx) => {
    const p = await tx.proposal.findFirst({
      where: { id, workspaceId: ctx.workspaceId },
      include: { client: { select: { name: true } }, contract: true },
    });
    if (!p) throw notFound("Proposal");
    return {
      id: p.id,
      title: p.title,
      status: p.status,
      clientName: p.client.name,
      totalCents: p.totalCents,
      currency: p.currency,
      createdAt: p.createdAt,
      content: proposalContentSchema.parse(p.contentJson),
      contract: toContract(p.contract),
    };
  });
}

/** DRAFT -> SENT. Mints a signing link (hash stored) and queues the email. */
export async function sendProposal(
  ctx: WorkspaceContext,
  id: string,
): Promise<void> {
  assertCan(ctx, "proposal:write");
  await withTenant(ctx, async (tx) => {
    const proposal = await tx.proposal.findFirst({
      where: { id },
      include: { client: true, workspace: { select: { name: true } } },
    });
    if (!proposal) throw notFound("Proposal");
    if (["ACCEPTED", "DECLINED"].includes(proposal.status))
      throw conflict("Proposal cannot be sent");
    const changed = await tx.proposal.updateMany({
      where: { id, status: { in: ["DRAFT", "SENT"] } },
      data: { status: "SENT", sentAt: new Date() },
    });
    if (!changed.count) throw conflict("Proposal cannot be sent");
    const token = randomToken(32);
    await tx.signingLink.create({
      data: {
        workspaceId: ctx.workspaceId,
        proposalId: id,
        tokenHash: sha256(token),
        expiresAt: new Date(Date.now() + LINK_TTL_MS),
      },
    });
    const link = `${getConfig().APP_URL}/sign/${token}`;
    await putEmail(
      ctx.workspaceId,
      {
        to: proposal.client.billingEmail,
        subject:
          `Proposal from ${proposal.workspace.name}: ${proposal.title}`.replace(
            /[\r\n]/g,
            " ",
          ),
        html: `<p>Hi ${escapeHtml(proposal.client.name)},</p><p>${escapeHtml(proposal.workspace.name)} sent a proposal for ${formatMoney(proposal.totalCents, proposal.currency)}.</p><p><a href="${link}">Review and sign</a></p>`,
      },
      tx,
    );
    await audit(tx, ctx, "proposal.send", "Proposal", id);
  });
}

/** After acceptance: one-click draft invoice. Idempotent per proposal. */
export async function createInvoiceFromProposal(
  ctx: WorkspaceContext,
  id: string,
): Promise<{ id: string }> {
  assertCan(ctx, "invoice:write");
  const proposal = await getProposal(ctx, id);
  if (proposal.status !== "ACCEPTED")
    throw conflict("Only accepted proposals can be invoiced");
  const clientId = await withTenant(ctx, async (tx) => {
    const p = await tx.proposal.findFirst({
      where: { id, workspaceId: ctx.workspaceId },
      select: { clientId: true },
    });
    if (!p) throw notFound("Proposal");
    return p.clientId;
  });
  const created = await createInvoice(
    ctx,
    {
      clientId,
      // Anchored to the signing date (not "now") so a double-click replays the same idempotent request.
      dueDate: new Date(
        (proposal.contract?.signedAt ?? new Date(0)).getTime() +
          14 * 86_400_000,
      ),
      notes: `From proposal: ${proposal.title}`,
      items: proposal.content.items,
    },
    `proposal-invoice-${id}`,
  );
  return { id: created.id };
}

// ---------- public signing (no login; authorised by an unguessable link) ----------

export interface SigningLinkRef {
  workspaceId: string;
  proposalId: string;
}

export async function resolveSigningLink(
  token: string,
): Promise<SigningLinkRef | null> {
  if (token.length < 20 || token.length > 100) return null;
  const link = await prisma.signingLink.findUnique({
    where: { tokenHash: sha256(token) },
  });
  if (!link || link.expiresAt < new Date()) return null;
  return { workspaceId: link.workspaceId, proposalId: link.proposalId };
}

const signerCtx = (ref: SigningLinkRef, who: string): WorkspaceContext => ({
  workspaceId: ref.workspaceId,
  userId: `signer:${who}`,
  role: "MEMBER",
});

export interface SigningView {
  workspaceName: string;
  clientName: string;
  title: string;
  status: ProposalStatus;
  currency: string;
  totalCents: number;
  content: ProposalContent;
  contract: ContractInfo | null;
}

export async function getSigningView(
  ref: SigningLinkRef,
): Promise<SigningView> {
  return withTenant(signerCtx(ref, "viewer"), async (tx) => {
    const p = await tx.proposal.findFirst({
      where: {
        id: ref.proposalId,
        workspaceId: ref.workspaceId,
        status: { in: ["SENT", "ACCEPTED"] },
      },
      include: {
        client: { select: { name: true } },
        workspace: { select: { name: true } },
        contract: true,
      },
    });
    if (!p) throw notFound("Proposal");
    return {
      workspaceName: p.workspace.name,
      clientName: p.client.name,
      title: p.title,
      status: p.status,
      currency: p.currency,
      totalCents: p.totalCents,
      content: proposalContentSchema.parse(p.contentJson),
      contract: toContract(p.contract),
    };
  });
}

export interface SignMeta {
  ip: string;
  userAgent: string;
}

/**
 * Records the signature. The status flip SENT -> ACCEPTED is a single conditional UPDATE,
 * so two simultaneous signatures cannot both succeed. The audit trail captures timestamp,
 * IP, user agent and the SHA-256 of the signed document (ESIGN / eIDAS basics).
 */
export async function signProposal(
  ref: SigningLinkRef,
  input: SignInput,
  meta: SignMeta,
): Promise<void> {
  const ctx = signerCtx(ref, input.signerEmail);
  await withTenant(ctx, async (tx): Promise<AutomationEvent> => {
    const p = await tx.proposal.findFirst({
      where: { id: ref.proposalId, workspaceId: ref.workspaceId },
      include: {
        client: { select: { name: true, billingEmail: true } },
        workspace: { select: { name: true } },
      },
    });
    if (!p) throw notFound("Proposal");

    const { count } = await tx.proposal.updateMany({
      where: { id: p.id, workspaceId: ref.workspaceId, status: "SENT" },
      data: { status: "ACCEPTED" },
    });
    if (count === 0) throw conflict("This proposal can no longer be signed");

    const signedAt = new Date();
    const documentHash = proposalDigest({
      title: p.title,
      clientName: p.client.name,
      currency: p.currency,
      totalCents: p.totalCents,
      content: proposalContentSchema.parse(p.contentJson),
    });
    const trail = {
      events: [
        {
          event: "signed",
          at: signedAt.toISOString(),
          signerName: input.signerName,
          signerEmail: input.signerEmail,
          ip: meta.ip,
          userAgent: meta.userAgent.slice(0, 300),
          documentHash,
          consent: "Agreed to sign electronically",
        },
      ],
    };
    const contract = await tx.contract.create({
      data: {
        workspaceId: ref.workspaceId,
        proposalId: p.id,
        signedAt,
        signerName: input.signerName,
        signerEmail: input.signerEmail,
        documentHash,
        auditTrailJson: trail as Prisma.InputJsonValue,
      },
    });
    await audit(tx, ctx, "contract.signed", "Contract", contract.id, {
      proposalId: p.id,
      documentHash,
    });
    const event = proposalAcceptedEvent({
      workspaceId: ref.workspaceId,
      workspaceName: p.workspace.name,
      clientName: p.client.name,
      clientEmail: p.client.billingEmail,
      currency: p.currency,
      totalCents: p.totalCents,
      proposalId: p.id,
      title: p.title,
    });
    await putEvent(tx, event);
    return event;
  });
}

export async function getContractPdf(
  ctx: WorkspaceContext,
  proposalId: string,
): Promise<{ filename: string; bytes: Uint8Array }> {
  const proposal = await getProposal(ctx, proposalId);
  if (!proposal.contract)
    throw conflict("This proposal has not been signed yet");
  const workspace = await prisma.workspace.findUnique({
    where: { id: ctx.workspaceId },
    select: { name: true },
  });
  const bytes = await renderContractPdf({
    workspaceName: workspace?.name ?? "ClientFlow",
    clientName: proposal.clientName,
    title: proposal.title,
    currency: proposal.currency,
    totalCents: proposal.totalCents,
    content: proposal.content,
    signedAt: proposal.contract.signedAt,
    signerName: proposal.contract.signerName,
    signerEmail: proposal.contract.signerEmail,
    documentHash: proposal.contract.documentHash,
  });
  return { filename: `contract-${proposal.id}.pdf`, bytes };
}
