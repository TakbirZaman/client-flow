import { forbidden } from "@/lib/errors";
import { prisma, type Tx } from "@/lib/db";
import type { WorkspaceContext } from "@/types";
export async function assertManager(
  ctx: WorkspaceContext,
  tx: Tx = prisma,
): Promise<void> {
  const member = await tx.membership.findUnique({
    where: {
      userId_workspaceId: { userId: ctx.userId, workspaceId: ctx.workspaceId },
    },
  });
  if (!member || !["OWNER", "ADMIN"].includes(member.role)) throw forbidden();
}
export async function lockWorkspace(tx: Tx, id: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "Workspace" WHERE id = ${id} FOR UPDATE`;
}
