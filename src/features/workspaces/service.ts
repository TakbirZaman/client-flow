// src/features/workspaces/service.ts
import { z } from "zod";
import { prisma } from "@/lib/db";
import { forbidden } from "@/lib/errors";
import type { WorkspaceContext } from "@/types";

export const rateSchema = z.object({
  defaultRateCents: z.number().int().min(0).max(10_000_000).nullable(),
});

function assertManager(ctx: WorkspaceContext): void {
  if (ctx.role !== "OWNER" && ctx.role !== "ADMIN") throw forbidden();
}

export async function getDefaultRate(
  ctx: WorkspaceContext,
): Promise<number | null> {
  assertManager(ctx);
  const ws = await prisma.workspace.findUniqueOrThrow({
    where: { id: ctx.workspaceId },
    select: { defaultRateCents: true },
  });
  return ws.defaultRateCents;
}

export async function setDefaultRate(
  ctx: WorkspaceContext,
  input: z.infer<typeof rateSchema>,
): Promise<void> {
  assertManager(ctx);
  await prisma.workspace.update({
    where: { id: ctx.workspaceId },
    data: { defaultRateCents: input.defaultRateCents },
  });
}
