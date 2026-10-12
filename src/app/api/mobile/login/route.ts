import { z } from "zod";
import { prisma } from "@/lib/db";
import { verifyPassword, authenticate } from "@/features/auth/service";
import {
  userHasTwoFactor,
  createPendingToken,
  completeTwoFactorLogin,
} from "@/features/auth/two-factor";
import { issueMobileSession } from "@/features/mobile/service";
import { rateLimit } from "@/lib/rate-limit";
const schema = z.object({
  email: z
    .string()
    .email()
    .transform((v) => v.toLowerCase()),
  password: z.string().max(256),
  pending: z.string().max(300).optional(),
  code: z.string().max(40).optional(),
  workspaceId: z.string().optional(),
});
export async function POST(r: Request) {
  const ip = r.headers.get("x-forwarded-for")?.split(",")[0] ?? "unknown";
  if (!(await rateLimit(`mobile-login:${ip}`, 20, 900)).ok)
    return Response.json({ error: "Try again later" }, { status: 429 });
  const parsed = schema.safeParse(await r.json().catch(() => null));
  if (!parsed.success)
    return Response.json({ error: "Invalid input" }, { status: 400 });
  const input = parsed.data;
  let user;
  if (input.pending && input.code)
    user = await completeTwoFactorLogin(input.pending, input.code);
  else if (await userHasTwoFactor(input.email)) {
    user = await verifyPassword(input);
    if (user)
      return Response.json(
        { pending: createPendingToken(user.id), requiresTwoFactor: true },
        { headers: { "Cache-Control": "no-store" } },
      );
  } else user = await authenticate(input);
  if (!user)
    return Response.json(
      { error: "Invalid credentials or code" },
      { status: 401 },
    );
  const memberships = await prisma.membership.findMany({
    where: { userId: user.id },
    include: { workspace: { select: { name: true } } },
    orderBy: { createdAt: "asc" },
  });
  const selected = input.workspaceId
    ? memberships.find((m) => m.workspaceId === input.workspaceId)
    : memberships[0];
  if (!selected)
    return Response.json({ error: "No workspace membership" }, { status: 403 });
  const token = await issueMobileSession(user.id, selected.workspaceId);
  return Response.json(
    {
      token,
      workspace: selected.workspace.name,
      workspaces: memberships.map((m) => ({
        id: m.workspaceId,
        name: m.workspace.name,
      })),
      role: selected.role,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
