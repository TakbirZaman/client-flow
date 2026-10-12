// src/features/billing/service.ts
import { prisma } from "@/lib/db";
import { getConfig } from "@/lib/config";
import { AppError, forbidden } from "@/lib/errors";
import { getStripe } from "@/lib/stripe";
import type { WorkspaceContext } from "@/types";

export type ConnectStatus = "NOT_STARTED" | "PENDING" | "ACTIVE";

function assertManager(ctx: WorkspaceContext): void {
  if (ctx.role !== "OWNER" && ctx.role !== "ADMIN") throw forbidden();
}

/** Live check against Stripe; also heals our cached flag if a webhook was missed. */
export async function getConnectStatus(
  ctx: WorkspaceContext,
): Promise<ConnectStatus> {
  assertManager(ctx);
  const ws = await prisma.workspace.findUniqueOrThrow({
    where: { id: ctx.workspaceId },
    select: { stripeAccountId: true, stripeOnboarded: true },
  });
  if (!ws.stripeAccountId) return "NOT_STARTED";
  const account = await getStripe().accounts.retrieve(ws.stripeAccountId);
  const active = account.charges_enabled && account.payouts_enabled;
  if (active !== ws.stripeOnboarded) {
    await prisma.workspace.update({
      where: { id: ctx.workspaceId },
      data: { stripeOnboarded: active },
    });
  }
  return active ? "ACTIVE" : "PENDING";
}

/** Cheap DB-only check for banners and guards (no Stripe call). */
export async function isPaymentsReady(workspaceId: string): Promise<boolean> {
  const ws = await prisma.workspace.findUnique({
    where: { id: workspaceId },
    select: { stripeOnboarded: true },
  });
  return ws?.stripeOnboarded ?? false;
}

/** Creates the Express account on first use, then returns a fresh onboarding link. */
export async function createOnboardingLink(
  ctx: WorkspaceContext,
): Promise<string> {
  assertManager(ctx);
  const stripe = getStripe();
  const ws = await prisma.workspace.findUniqueOrThrow({
    where: { id: ctx.workspaceId },
    select: { stripeAccountId: true },
  });

  let accountId = ws.stripeAccountId;
  if (!accountId) {
    const created = await stripe.accounts.create({
      type: "express",
      metadata: { workspaceId: ctx.workspaceId },
      capabilities: {
        card_payments: { requested: true },
        transfers: { requested: true },
      },
    });
    // Guard against a double-click creating two accounts: only the first write wins.
    const { count } = await prisma.workspace.updateMany({
      where: { id: ctx.workspaceId, stripeAccountId: null },
      data: { stripeAccountId: created.id },
    });
    if (count === 1) {
      accountId = created.id;
    } else {
      await stripe.accounts.del(created.id);
      const current = await prisma.workspace.findUniqueOrThrow({
        where: { id: ctx.workspaceId },
        select: { stripeAccountId: true },
      });
      accountId = current.stripeAccountId;
    }
  }
  if (!accountId)
    throw new AppError("INTERNAL", "Could not create payout account", 502);

  const appUrl = getConfig().APP_URL;
  const link = await stripe.accountLinks.create({
    account: accountId,
    type: "account_onboarding",
    refresh_url: `${appUrl}/settings/payments`,
    return_url: `${appUrl}/settings/payments?return=1`,
  });
  return link.url;
}

/** Webhook: account.updated. */
export async function syncAccountStatus(
  accountId: string,
  active: boolean,
): Promise<void> {
  await prisma.workspace.updateMany({
    where: { stripeAccountId: accountId },
    data: { stripeOnboarded: active },
  });
}

/** Where client money goes. Refuses to take payment if the workspace can't be paid out. */
export async function getPayoutDestination(
  workspaceId: string,
): Promise<string> {
  const ws = await prisma.workspace.findUnique({
    where: { id: workspaceId },
    select: { stripeAccountId: true, stripeOnboarded: true },
  });
  if (!ws?.stripeAccountId || !ws.stripeOnboarded) {
    throw new AppError(
      "CONFLICT",
      "This business has not finished setting up payments",
      409,
    );
  }
  return ws.stripeAccountId;
}
