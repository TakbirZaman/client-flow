// src/features/ai/guard.ts
import type { Plan } from "@prisma/client";
import { prisma, withTenant } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { assertCan } from "@/lib/permissions";
import { rateLimit } from "@/lib/rate-limit";
import { costMicros, type Completion } from "@/lib/ai";
import type { WorkspaceContext } from "@/types";

/** Monthly AI budget per plan, in micro-USD (1_000_000 = $1). Credit packs would add on top. */
export const PLAN_BUDGET_MICROS: Record<Plan, number> = {
  SOLO: 1_000_000,
  TEAM: 5_000_000,
  AGENCY: 20_000_000,
  ENTERPRISE: 100_000_000,
};

export function startOfMonthUtc(now: Date = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

export interface AiUsageSummary {
  spentMicros: number;
  budgetMicros: number;
}

export async function getAiUsageSummary(
  ctx: WorkspaceContext,
): Promise<AiUsageSummary> {
  const workspace = await prisma.workspace.findUniqueOrThrow({
    where: { id: ctx.workspaceId },
    select: { plan: true },
  });
  const spent = await withTenant(ctx, (tx) =>
    tx.aiUsage.aggregate({
      where: {
        workspaceId: ctx.workspaceId,
        createdAt: { gte: startOfMonthUtc() },
      },
      _sum: { costMicros: true },
    }),
  );
  return {
    spentMicros: spent._sum.costMicros ?? 0,
    budgetMicros: PLAN_BUDGET_MICROS[workspace.plan],
  };
}

/** Permission + per-user rate limit + monthly credit limit. Run before every model call. */
export async function assertCanUseAi(ctx: WorkspaceContext): Promise<void> {
  assertCan(ctx, "ai:use");
  const limit = await rateLimit(`ai:${ctx.userId}`, 10, 60);
  if (!limit.ok)
    throw new AppError(
      "RATE_LIMITED",
      "You are generating drafts too quickly. Wait a minute and try again.",
      429,
    );
  const { spentMicros, budgetMicros } = await getAiUsageSummary(ctx);
  if (spentMicros >= budgetMicros) {
    throw new AppError(
      "RATE_LIMITED",
      "Your workspace has used its AI credits for this month.",
      429,
    );
  }
}

/** Every model call is logged, with exact cost. */
export async function recordUsage(
  ctx: WorkspaceContext,
  feature: string,
  c: Completion,
): Promise<void> {
  const micros = costMicros(c.model, c.tokensIn, c.tokensOut);
  await withTenant(ctx, (tx) =>
    tx.aiUsage.create({
      data: {
        workspaceId: ctx.workspaceId,
        feature,
        tokensIn: c.tokensIn,
        tokensOut: c.tokensOut,
        costMicros: micros,
        costCents: Math.round(micros / 10_000),
      },
    }),
  );
}
