// src/features/dashboard/service.ts
import { withTenant } from "@/lib/db";
import { can } from "@/lib/permissions";
import type { WorkspaceContext } from "@/types";

export interface DashboardStats {
  outstanding: { currency: string; cents: number }[];
  overdueCount: number;
  paid: { currency: string; cents: number }[];
  activeProjects: number;
  hoursThisWeek: number;
  canSeeFinance: boolean;
}

function startOfWeek(now: Date): Date {
  const d = new Date(now);
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d;
}

export async function getDashboardStats(
  ctx: WorkspaceContext,
): Promise<DashboardStats> {
  const canSeeFinance = can(ctx.role, "invoice:read");
  const now = new Date();
  return withTenant(ctx, async (tx) => {
    const [outstanding, overdueCount, paid, activeProjects, time] =
      await Promise.all([
        canSeeFinance
          ? tx.invoice.groupBy({
              by: ["currency"],
              where: {
                workspaceId: ctx.workspaceId,
                status: { in: ["SENT", "VIEWED", "OVERDUE"] },
                deletedAt: null,
              },
              _sum: { totalCents: true },
            })
          : null,
        canSeeFinance
          ? tx.invoice.count({
              where: {
                workspaceId: ctx.workspaceId,
                status: "OVERDUE",
                deletedAt: null,
              },
            })
          : 0,
        canSeeFinance
          ? tx.invoice.groupBy({
              by: ["currency"],
              where: {
                workspaceId: ctx.workspaceId,
                status: "PAID",
                paidAt: { gte: new Date(now.getTime() - 30 * 86_400_000) },
              },
              _sum: { totalCents: true },
            })
          : null,
        tx.project.count({
          where: {
            workspaceId: ctx.workspaceId,
            status: "ACTIVE",
            deletedAt: null,
          },
        }),
        tx.timeEntry.aggregate({
          where: {
            workspaceId: ctx.workspaceId,
            startedAt: { gte: startOfWeek(now) },
          },
          _sum: { durationSec: true },
        }),
      ]);
    return {
      outstanding: (outstanding ?? []).map((r) => ({
        currency: r.currency,
        cents: r._sum.totalCents ?? 0,
      })),
      overdueCount,
      paid: (paid ?? []).map((r) => ({
        currency: r.currency,
        cents: r._sum.totalCents ?? 0,
      })),
      activeProjects,
      hoursThisWeek:
        Math.round(((time._sum.durationSec ?? 0) / 3600) * 10) / 10,
      canSeeFinance,
    };
  });
}
