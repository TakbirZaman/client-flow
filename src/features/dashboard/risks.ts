// src/features/dashboard/risks.ts
import { withTenant } from "@/lib/db";
import { formatMoney } from "@/lib/money";
import { can } from "@/lib/permissions";
import type { WorkspaceContext } from "@/types";

export interface Risk {
  kind: "OVER_BUDGET" | "STALLED_TASK" | "INVOICE_OVERDUE" | "INVOICE_DUE_SOON";
  severity: "high" | "medium";
  label: string;
  href: string;
}

const STALLED_DAYS = 7;
const DUE_SOON_DAYS = 3;

/** Pure: cost of tracked time at the rate stored on each entry. Entries without a rate cost nothing. */
export function costOfTime(
  rows: { rateCents: number | null; seconds: number }[],
): number {
  return rows.reduce(
    (sum, r) =>
      sum + (r.rateCents ? Math.round((r.seconds / 3600) * r.rateCents) : 0),
    0,
  );
}

/**
 * Rule-based on purpose: deterministic, free, and explainable. (An LLM adds nothing to
 * "is spend greater than budget?")
 */
export async function getRisks(
  ctx: WorkspaceContext,
  now: Date = new Date(),
): Promise<Risk[]> {
  const risks: Risk[] = [];
  const stalledBefore = new Date(now.getTime() - STALLED_DAYS * 86_400_000);
  const soon = new Date(now.getTime() + DUE_SOON_DAYS * 86_400_000);
  const finance = can(ctx.role, "invoice:read");

  await withTenant(ctx, async (tx) => {
    // 1. Projects over budget (one grouped query per step, no per-project queries).
    const budgeted = await tx.project.findMany({
      where: {
        workspaceId: ctx.workspaceId,
        status: "ACTIVE",
        deletedAt: null,
        budgetCents: { not: null },
      },
      select: {
        id: true,
        name: true,
        budgetCents: true,
        client: { select: { currency: true } },
        tasks: { select: { id: true } },
      },
    });
    if (budgeted.length > 0) {
      const projectOfTask = new Map<string, string>();
      for (const p of budgeted)
        for (const t of p.tasks) projectOfTask.set(t.id, p.id);
      const grouped = await tx.timeEntry.groupBy({
        by: ["taskId", "rateCents"],
        where: {
          workspaceId: ctx.workspaceId,
          billable: true,
          taskId: { in: Array.from(projectOfTask.keys()) },
        },
        _sum: { durationSec: true },
      });
      const perProject = new Map<
        string,
        { rateCents: number | null; seconds: number }[]
      >();
      for (const g of grouped) {
        const projectId = projectOfTask.get(g.taskId);
        if (!projectId) continue;
        const list = perProject.get(projectId) ?? [];
        list.push({ rateCents: g.rateCents, seconds: g._sum.durationSec ?? 0 });
        perProject.set(projectId, list);
      }
      for (const p of budgeted) {
        const cost = costOfTime(perProject.get(p.id) ?? []);
        if (p.budgetCents !== null && cost > p.budgetCents) {
          risks.push({
            kind: "OVER_BUDGET",
            severity: "high",
            label: `${p.name} is over budget (${formatMoney(cost, p.client.currency)} of ${formatMoney(p.budgetCents, p.client.currency)})`,
            href: `/projects/${p.id}`,
          });
        }
      }
    }

    // 2. Stalled tasks.
    const stalled = await tx.task.findMany({
      where: {
        workspaceId: ctx.workspaceId,
        status: "IN_PROGRESS",
        updatedAt: { lt: stalledBefore },
        project: { deletedAt: null },
      },
      orderBy: { updatedAt: "asc" },
      take: 5,
      include: { project: { select: { id: true, name: true } } },
    });
    for (const t of stalled) {
      risks.push({
        kind: "STALLED_TASK",
        severity: "medium",
        label: `"${t.title}" in ${t.project.name} has had no updates for ${STALLED_DAYS}+ days`,
        href: `/projects/${t.project.id}`,
      });
    }

    // 3. At-risk invoices (finance roles only).
    if (finance) {
      const invoices = await tx.invoice.findMany({
        where: {
          workspaceId: ctx.workspaceId,
          deletedAt: null,
          OR: [
            { status: "OVERDUE" },
            {
              status: { in: ["SENT", "VIEWED"] },
              dueDate: { lte: soon, gte: now },
            },
          ],
        },
        orderBy: { dueDate: "asc" },
        take: 8,
        include: { client: { select: { name: true } } },
      });
      for (const i of invoices) {
        const overdue = i.status === "OVERDUE";
        risks.push({
          kind: overdue ? "INVOICE_OVERDUE" : "INVOICE_DUE_SOON",
          severity: overdue ? "high" : "medium",
          label: `${i.number} (${i.client.name}, ${formatMoney(i.totalCents, i.currency)}) ${overdue ? "is overdue" : `is due ${i.dueDate.toISOString().slice(0, 10)}`}`,
          href: `/invoices/${i.id}`,
        });
      }
    }
  });

  return risks.sort((a, b) =>
    a.severity === b.severity ? 0 : a.severity === "high" ? -1 : 1,
  );
}
