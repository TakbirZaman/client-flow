// src/lib/idempotency.ts
import type { Prisma } from "@prisma/client";
import type { Tx } from "@/lib/db";
import type { WorkspaceContext } from "@/types";
import { conflict } from "@/lib/errors";
import { sha256 } from "@/lib/crypto";

/**
 * Replays the stored response when the same Idempotency-Key + same body is seen again.
 * Same key with a different body is a 409. Runs inside the caller's tenant transaction,
 * so the key and the money record commit (or roll back) together.
 */
export async function withIdempotency<T extends Prisma.InputJsonValue>(
  tx: Tx,
  ctx: WorkspaceContext,
  key: string | undefined,
  body: unknown,
  run: () => Promise<T>,
): Promise<T> {
  if (!key) return run();
  const requestHash = sha256(JSON.stringify(body));
  const existing = await tx.idempotencyKey.findUnique({
    where: { workspaceId_key: { workspaceId: ctx.workspaceId, key } },
  });
  if (existing) {
    if (existing.requestHash !== requestHash)
      throw conflict("Idempotency-Key reused with a different request body");
    return existing.responseJson as T;
  }
  const result = await run();
  await tx.idempotencyKey.create({
    data: {
      workspaceId: ctx.workspaceId,
      key,
      requestHash,
      responseJson: result,
    },
  });
  return result;
}
