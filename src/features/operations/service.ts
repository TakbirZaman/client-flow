import argon2 from "argon2";
import { z } from "zod";
import { prisma, withTenant } from "@/lib/db";
import { assertManager, lockWorkspace } from "@/lib/manage";
import { audit } from "@/lib/audit";
import { conflict, forbidden, notFound } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { laborCost, margin, monday } from "./calculations";
import type { WorkspaceContext } from "@/types";

export async function analytics(ctx: WorkspaceContext, week: string) {
  await assertManager(ctx);
  const start = monday(week);
  return withTenant(ctx, async (tx) => {
    const members = await tx.membership.findMany({
      where: { workspaceId: ctx.workspaceId },
      include: { user: { select: { name: true, email: true } } },
    });
    const clients = await tx.client.findMany({
      where: { deletedAt: null },
      include: {
        projects: { include: { tasks: { include: { timeEntries: true } } } },
        invoices: { where: { status: "PAID", deletedAt: null } },
      },
    });
    const allocations = await tx.capacityAllocation.findMany({
      where: { weekStart: start },
    });
    const rates = new Map(members.map((m) => [m.userId, m]));
    return {
      start,
      members,
      allocations,
      clients: clients.map((c) => {
        const entries = c.projects.flatMap((p) =>
          p.tasks.flatMap((t) => t.timeEntries),
        );
        const revenue = c.invoices.reduce((sum, i) => sum + i.subtotalCents, 0);
        const missingRates = entries.some(
          (e) => !rates.get(e.userId)?.costRateCents,
        );
        const currencyMismatch = entries.some(
          (e) => rates.get(e.userId)?.costCurrency !== c.currency,
        );
        const cost =
          missingRates || currencyMismatch
            ? null
            : laborCost(
                entries.map((e) => ({
                  durationSec: e.durationSec,
                  costRateCents: rates.get(e.userId)?.costRateCents ?? 0,
                })),
              );
        return {
          id: c.id,
          name: c.name,
          currency: c.currency,
          revenue,
          cost,
          profit: cost === null ? null : revenue - cost,
          margin: cost === null ? null : margin(revenue, cost),
          hours: entries.reduce((s, e) => s + e.durationSec / 3600, 0),
          projects: c.projects,
          missingRates,
          currencyMismatch,
        };
      }),
    };
  });
}
export async function setCapacity(ctx: WorkspaceContext, raw: unknown) {
  const input = z
    .object({
      userId: z.string(),
      costCurrency: z
        .string()
        .regex(/^[A-Z]{3}$/)
        .default("USD"),
      costRateCents: z.coerce.number().int().min(0).max(10000000),
      weeklyCapacityHours: z.coerce.number().int().min(0).max(168),
    })
    .parse(raw);
  await withTenant(ctx, async (tx) => {
    await assertManager(ctx, tx);
    const result = await tx.membership.updateMany({
      where: { workspaceId: ctx.workspaceId, userId: input.userId },
      data: {
        costRateCents: input.costRateCents,
        costCurrency: input.costCurrency,
        weeklyCapacityHours: input.weeklyCapacityHours,
      },
    });
    if (!result.count) throw notFound("Member");
    await audit(tx, ctx, "capacity.settings", "User", input.userId);
  });
}
export async function allocate(ctx: WorkspaceContext, raw: unknown) {
  const input = z
    .object({
      userId: z.string(),
      projectId: z.string(),
      week: z.string(),
      hours: z.coerce.number().int().min(0).max(168),
    })
    .parse(raw);
  return withTenant(ctx, async (tx) => {
    await assertManager(ctx, tx);
    if (
      !(await tx.membership.findUnique({
        where: {
          userId_workspaceId: {
            userId: input.userId,
            workspaceId: ctx.workspaceId,
          },
        },
      })) ||
      !(await tx.project.findFirst({
        where: { id: input.projectId, deletedAt: null },
      }))
    )
      throw notFound("Member or project");
    const key = {
      workspaceId: ctx.workspaceId,
      userId: input.userId,
      projectId: input.projectId,
      weekStart: monday(input.week),
    };
    await tx.capacityAllocation.upsert({
      where: { workspaceId_userId_projectId_weekStart: key },
      create: { ...key, hours: input.hours },
      update: { hours: input.hours },
    });
    await audit(tx, ctx, "capacity.allocate", "Project", input.projectId, {
      hours: input.hours,
    });
  });
}
export async function transferOwnership(ctx: WorkspaceContext, raw: unknown) {
  const input = z
    .object({
      userId: z.string().min(1),
      password: z.string().min(1).max(256),
      confirmation: z.literal("TRANSFER"),
    })
    .parse(raw);
  if (!(await rateLimit(`transfer:${ctx.userId}`, 5, 900)).ok)
    throw forbidden("Try again later");
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: ctx.userId },
  });
  if (
    !user.passwordHash ||
    !(await argon2.verify(user.passwordHash, input.password))
  )
    throw forbidden("Incorrect password");
  await withTenant(ctx, async (tx) => {
    await lockWorkspace(tx, ctx.workspaceId);
    const members = await tx.membership.findMany({
      where: { workspaceId: ctx.workspaceId },
    });
    if (members.find((m) => m.userId === ctx.userId)?.role !== "OWNER")
      throw forbidden();
    if (input.userId === ctx.userId) throw conflict("Choose another member");
    const target = members.find((m) => m.userId === input.userId);
    if (!target) throw notFound("Member");
    await tx.membership.updateMany({
      where: { workspaceId: ctx.workspaceId, role: "OWNER" },
      data: { role: "ADMIN" },
    });
    await tx.membership.update({
      where: { id: target.id },
      data: { role: "OWNER" },
    });
    await audit(tx, ctx, "workspace.owner_transferred", "User", input.userId);
  });
}
