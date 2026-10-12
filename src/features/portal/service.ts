// src/features/portal/service.ts
import type { InvoiceStatus, ProjectStatus } from "@prisma/client";
import { prisma, withTenant, type Tx } from "@/lib/db";
import { getConfig } from "@/lib/config";
import { randomToken, sha256 } from "@/lib/crypto";
import { AppError, notFound } from "@/lib/errors";
import { getStripe } from "@/lib/stripe";
import { platformFeeCents } from "@/lib/money";
import { getPayoutDestination } from "@/features/billing/service";
import type { WorkspaceContext } from "@/types";

const LINK_TTL_MS = 14 * 24 * 60 * 60 * 1000;

export interface PortalLink {
  workspaceId: string;
  clientId: string;
}

/** Returns the RAW token once. Only its SHA-256 is stored. */
export async function issuePortalLink(
  workspaceId: string,
  clientId: string,
  tx: Tx = prisma,
): Promise<string> {
  const token = randomToken(32);
  await tx.portalLink.create({
    data: {
      workspaceId,
      clientId,
      tokenHash: sha256(token),
      expiresAt: new Date(Date.now() + LINK_TTL_MS),
    },
  });
  return token;
}

export async function resolvePortalLink(
  token: string,
): Promise<PortalLink | null> {
  if (token.length < 20 || token.length > 100) return null;
  const link = await prisma.portalLink.findUnique({
    where: { tokenHash: sha256(token) },
  });
  if (!link || link.expiresAt < new Date()) return null;
  return { workspaceId: link.workspaceId, clientId: link.clientId };
}

const portalCtx = (link: PortalLink): WorkspaceContext => ({
  workspaceId: link.workspaceId,
  userId: `portal:${link.clientId}`,
  role: "MEMBER",
});

export interface PortalData {
  workspaceName: string;
  clientName: string;
  projects: {
    id: string;
    name: string;
    status: ProjectStatus;
    done: number;
    total: number;
  }[];
  invoices: {
    id: string;
    number: string;
    status: InvoiceStatus;
    totalCents: number;
    currency: string;
    dueDate: Date;
  }[];
}

export async function getPortalData(link: PortalLink): Promise<PortalData> {
  const ctx = portalCtx(link);
  return withTenant(ctx, async (tx) => {
    const client = await tx.client.findFirst({
      where: {
        id: link.clientId,
        workspaceId: link.workspaceId,
        deletedAt: null,
      },
      include: { workspace: { select: { name: true } } },
    });
    if (!client) throw notFound("Client");

    const [projects, invoices] = await Promise.all([
      tx.project.findMany({
        where: {
          workspaceId: link.workspaceId,
          clientId: link.clientId,
          deletedAt: null,
        },
        include: { tasks: { select: { status: true } } },
        orderBy: { createdAt: "desc" },
      }),
      tx.invoice.findMany({
        where: {
          workspaceId: link.workspaceId,
          clientId: link.clientId,
          deletedAt: null,
          status: { notIn: ["DRAFT", "VOID"] },
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    // First view flips SENT -> VIEWED.
    await tx.invoice.updateMany({
      where: {
        workspaceId: link.workspaceId,
        clientId: link.clientId,
        status: "SENT",
      },
      data: { status: "VIEWED" },
    });

    return {
      workspaceName: client.workspace.name,
      clientName: client.name,
      projects: projects.map((p) => ({
        id: p.id,
        name: p.name,
        status: p.status,
        total: p.tasks.length,
        done: p.tasks.filter((t) => t.status === "DONE").length,
      })),
      invoices: invoices.map((i) => ({
        id: i.id,
        number: i.number,
        status: i.status === "SENT" ? "VIEWED" : i.status,
        totalCents: i.totalCents,
        currency: i.currency,
        dueDate: i.dueDate,
      })),
    };
  });
}

/** Creates a Stripe Checkout session for an invoice that belongs to the link's client. */
export async function createPortalCheckout(
  link: PortalLink,
  invoiceId: string,
): Promise<string> {
  const ctx = portalCtx(link);
  const invoice = await withTenant(ctx, (tx) =>
    tx.invoice.findFirst({
      where: {
        id: invoiceId,
        workspaceId: link.workspaceId,
        clientId: link.clientId, // IDOR guard: only this client's invoices
        deletedAt: null,
        status: { in: ["SENT", "VIEWED", "OVERDUE"] },
      },
      include: { payments: { where: { status: "SUCCEEDED" } } },
    }),
  );
  if (!invoice) throw new AppError("NOT_FOUND", "Invoice not payable", 404);

  const remaining =
    invoice.totalCents -
    invoice.payments.reduce((s, p) => s + p.amountCents, 0);
  if (remaining <= 0)
    throw new AppError("CONFLICT", "Invoice already paid", 409);
  // Destination charge: funds settle to the workspace's connected account, minus our fee.
  const destination = await getPayoutDestination(link.workspaceId);
  const appUrl = getConfig().APP_URL;
  const session = await getStripe().checkout.sessions.create(
    {
      mode: "payment",
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: invoice.currency.toLowerCase(),
            unit_amount: remaining,
            product_data: { name: `Invoice ${invoice.number}` },
          },
        },
      ],
      metadata: { workspaceId: link.workspaceId, invoiceId: invoice.id },
      payment_intent_data: {
        metadata: { workspaceId: link.workspaceId, invoiceId: invoice.id },
        on_behalf_of: destination,
        transfer_data: { destination },
        application_fee_amount: platformFeeCents(remaining),
      },
      success_url: `${appUrl}/portal/paid`,
      cancel_url: `${appUrl}/portal/paid?cancelled=1`,
    },
    {
      idempotencyKey: `checkout-${invoice.id}-${remaining}-${Math.floor(Date.now() / 1800000)}`,
    },
  );
  if (!session.url)
    throw new AppError("INTERNAL", "Could not start checkout", 502);
  return session.url;
}
