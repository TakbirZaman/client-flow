import { prisma } from "@/lib/db";
import { randomToken, sha256 } from "@/lib/crypto";
import type { WorkspaceContext } from "@/types";
export async function issueMobileSession(userId: string, workspaceId: string) {
  const m = await prisma.membership.findUnique({
    where: { userId_workspaceId: { userId, workspaceId } },
  });
  if (!m) return null;
  const token = `cf_mobile_${randomToken(32)}`;
  await prisma.mobileSession.create({
    data: {
      userId,
      workspaceId,
      tokenHash: sha256(token),
      expiresAt: new Date(Date.now() + 7 * 86400000),
    },
  });
  return token;
}
export async function resolveMobileSession(
  token: string,
): Promise<WorkspaceContext | null> {
  if (!token.startsWith("cf_mobile_") || token.length > 120) return null;
  const s = await prisma.mobileSession.findUnique({
    where: { tokenHash: sha256(token) },
  });
  if (!s || s.expiresAt <= new Date()) return null;
  const m = await prisma.membership.findUnique({
    where: {
      userId_workspaceId: { userId: s.userId, workspaceId: s.workspaceId },
    },
  });
  return m
    ? { userId: m.userId, workspaceId: m.workspaceId, role: m.role }
    : null;
}
