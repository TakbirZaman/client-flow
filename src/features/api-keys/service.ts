// src/features/api-keys/service.ts
import { prisma } from "@/lib/db";
import { randomToken, sha256 } from "@/lib/crypto";
import { forbidden } from "@/lib/errors";
import type { WorkspaceContext } from "@/types";

export const API_KEY_PREFIX = "cf_live_";

export interface ApiKeyDto {
  id: string;
  name: string;
  prefix: string;
  lastUsedAt: Date | null;
  createdAt: Date;
}

function assertManager(ctx: WorkspaceContext): void {
  if (ctx.role !== "OWNER" && ctx.role !== "ADMIN") throw forbidden();
}

export async function listApiKeys(ctx: WorkspaceContext): Promise<ApiKeyDto[]> {
  assertManager(ctx);
  return prisma.apiKey.findMany({
    where: { workspaceId: ctx.workspaceId, revokedAt: null },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      prefix: true,
      lastUsedAt: true,
      createdAt: true,
    },
  });
}

/** The raw key is returned exactly once; only its SHA-256 is stored. */
export async function createApiKey(
  ctx: WorkspaceContext,
  name: string,
): Promise<string> {
  assertManager(ctx);
  const secret = randomToken(32);
  const raw = `${API_KEY_PREFIX}${secret}`;
  await prisma.apiKey.create({
    data: {
      workspaceId: ctx.workspaceId,
      name,
      prefix: raw.slice(0, 12),
      keyHash: sha256(raw),
    },
  });
  return raw;
}

export async function revokeApiKey(
  ctx: WorkspaceContext,
  id: string,
): Promise<void> {
  assertManager(ctx);
  await prisma.apiKey.updateMany({
    where: { id, workspaceId: ctx.workspaceId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function resolveApiKey(
  raw: string,
): Promise<WorkspaceContext | null> {
  if (!raw.startsWith(API_KEY_PREFIX) || raw.length > 120) return null;
  const key = await prisma.apiKey.findUnique({
    where: { keyHash: sha256(raw) },
  });
  if (!key || key.revokedAt) return null;
  void prisma.apiKey
    .update({ where: { id: key.id }, data: { lastUsedAt: new Date() } })
    .catch(() => undefined);
  // API keys act with ADMIN rights inside their own workspace.
  return {
    workspaceId: key.workspaceId,
    userId: `apikey:${key.id}`,
    role: "ADMIN",
  };
}
