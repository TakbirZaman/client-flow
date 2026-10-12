import { prisma } from "@/lib/db";
import { sha256, randomToken } from "@/lib/crypto";
import { resolveMobileSession } from "@/features/mobile/service";
import { rateLimit } from "@/lib/rate-limit";
import { z } from "zod";
function bearer(r: Request) {
  return (
    r.headers.get("authorization")?.match(/^Bearer (cf_mobile_.+)$/)?.[1] ?? ""
  );
}
const headers = { "Cache-Control": "no-store" };
export async function GET(r: Request) {
  const ctx = await resolveMobileSession(bearer(r));
  if (!ctx)
    return Response.json(
      { error: "Session expired" },
      { status: 401, headers },
    );
  const rows = await prisma.membership.findMany({
    where: { userId: ctx.userId },
    include: { workspace: { select: { name: true } } },
    orderBy: { createdAt: "asc" },
  });
  return Response.json(
    {
      workspaceId: ctx.workspaceId,
      role: ctx.role,
      workspaces: rows.map((m) => ({
        id: m.workspaceId,
        name: m.workspace.name,
        role: m.role,
      })),
    },
    { headers },
  );
}
export async function POST(r: Request) {
  const raw = bearer(r);
  const ctx = await resolveMobileSession(raw);
  if (!ctx)
    return Response.json(
      { error: "Session expired" },
      { status: 401, headers },
    );
  if (!(await rateLimit(`mobile-switch:${ctx.userId}`, 20, 60)).ok)
    return Response.json(
      { error: "Try again later" },
      { status: 429, headers },
    );
  const input = z
    .object({ workspaceId: z.string().min(1) })
    .safeParse(await r.json().catch(() => null));
  if (!input.success)
    return Response.json(
      { error: "Invalid workspace" },
      { status: 400, headers },
    );
  const token = `cf_mobile_${randomToken(32)}`;
  const selected = await prisma.$transaction(async (tx) => {
    const session = await tx.mobileSession.findUnique({
      where: { tokenHash: sha256(raw) },
    });
    if (!session || session.expiresAt <= new Date()) return null;
    const member = await tx.membership.findUnique({
      where: {
        userId_workspaceId: {
          userId: ctx.userId,
          workspaceId: input.data.workspaceId,
        },
      },
    });
    if (!member) return null;
    // Preserve original expiry: switching workspaces must not extend login indefinitely.
    const removed = await tx.mobileSession.deleteMany({
      where: { id: session.id },
    });
    if (!removed.count) return null;
    await tx.mobileSession.create({
      data: {
        userId: ctx.userId,
        workspaceId: member.workspaceId,
        tokenHash: sha256(token),
        expiresAt: session.expiresAt,
      },
    });
    return member;
  });
  if (!selected)
    return Response.json(
      { error: "Workspace unavailable" },
      { status: 403, headers },
    );
  return Response.json(
    { token, role: selected.role, workspaceId: selected.workspaceId },
    { headers },
  );
}
