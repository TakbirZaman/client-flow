// src/lib/db.ts
import { Prisma, PrismaClient } from "@prisma/client";
import type { WorkspaceContext } from "@/types";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma: PrismaClient =
  globalForPrisma.prisma ?? new PrismaClient({ log: ["warn", "error"] });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

export type Tx = Prisma.TransactionClient;

/**
 * Enforcement layer 1 + 2: every tenant query runs inside a transaction that sets
 * app.workspace_id, which the PostgreSQL RLS policies read. set_config(..., true)
 * is transaction-local, so it can never leak across pooled connections.
 */
export async function withTenant<T>(
  ctx: WorkspaceContext,
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.workspace_id', ${ctx.workspaceId}, true)`;
    return fn(tx);
  });
}
