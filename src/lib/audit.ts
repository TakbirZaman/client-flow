// src/lib/audit.ts
import type { Prisma } from "@prisma/client";
import type { Tx } from "@/lib/db";
import type { WorkspaceContext } from "@/types";

export async function audit(
  tx: Tx,
  ctx: WorkspaceContext,
  action: string,
  entity: string,
  entityId: string,
  metadata?: Prisma.InputJsonValue,
): Promise<void> {
  await tx.auditLog.create({
    data: {
      workspaceId: ctx.workspaceId,
      actorId: ctx.userId,
      action,
      entity,
      entityId,
      metadata,
    },
  });
}
