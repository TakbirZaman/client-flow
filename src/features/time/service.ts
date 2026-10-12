// src/features/time/service.ts
import { withTenant } from "@/lib/db";
import { assertCan } from "@/lib/permissions";
import { audit } from "@/lib/audit";
import { notFound } from "@/lib/errors";
import type { LogTimeInput } from "@/features/time/schemas";
import type { WorkspaceContext } from "@/types";

export async function logTime(
  ctx: WorkspaceContext,
  input: LogTimeInput,
): Promise<{ id: string }> {
  assertCan(ctx, "time:write");
  return withTenant(ctx, async (tx) => {
    const task = await tx.task.findFirst({
      where: { id: input.taskId, workspaceId: ctx.workspaceId },
      select: { id: true },
    });
    if (!task) throw notFound("Task");
    const workspace = await tx.workspace.findUnique({
      where: { id: ctx.workspaceId },
      select: { defaultRateCents: true },
    });
    const entry = await tx.timeEntry.create({
      data: {
        workspaceId: ctx.workspaceId,
        taskId: task.id,
        userId: ctx.userId,
        startedAt: input.startedAt,
        durationSec: input.durationSec,
        billable: input.billable,
        rateCents: input.rateCents ?? workspace?.defaultRateCents ?? undefined,
      },
    });
    await audit(tx, ctx, "time.log", "TimeEntry", entry.id, {
      durationSec: input.durationSec,
    });
    return { id: entry.id };
  });
}
