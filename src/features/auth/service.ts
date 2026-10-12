// src/features/auth/service.ts
import argon2 from "argon2";
import { prisma } from "@/lib/db";
import { conflict } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { randomToken } from "@/lib/crypto";
import { loginSchema, type SignupInput } from "@/features/auth/schemas";

export interface AuthUser {
  id: string;
  email: string;
  name: string | null;
}

let dummyHash: string | undefined;

/** Checks email + password only. Constant-ish time for unknown emails, rate limited per email. */
export async function verifyPassword(raw: unknown): Promise<AuthUser | null> {
  const parsed = loginSchema.safeParse(raw);
  if (!parsed.success) return null;
  const { email, password } = parsed.data;

  const limit = await rateLimit(`login:${email}`, 10, 15 * 60);
  if (!limit.ok) return null;

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user?.passwordHash) {
    dummyHash ??= await argon2.hash("not-a-real-password", {
      type: argon2.argon2id,
    });
    await argon2.verify(dummyHash, password);
    return null;
  }
  const valid = await argon2.verify(user.passwordHash, password);
  return valid ? { id: user.id, email: user.email, name: user.name } : null;
}

/**
 * Password-only sign-in. Accounts with 2FA enabled are REFUSED here, so this provider can never be
 * used to bypass the second factor; they must go through the "totp" provider instead.
 */
export async function authenticate(raw: unknown): Promise<AuthUser | null> {
  const user = await verifyPassword(raw);
  if (!user) return null;
  const row = await prisma.user.findUnique({
    where: { id: user.id },
    select: { totpEnabledAt: true },
  });
  return row?.totpEnabledAt ? null : user;
}

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "workspace"
  );
}

/** Creates user + workspace + OWNER membership atomically. */
export async function registerAccount(
  input: SignupInput,
): Promise<{ userId: string; workspaceId: string }> {
  const existing = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true },
  });
  if (existing) throw conflict("An account with this email already exists");

  const passwordHash = await argon2.hash(input.password, {
    type: argon2.argon2id,
  });
  const slug = `${slugify(input.workspaceName)}-${randomToken(3)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "x")}`;

  return prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: { email: input.email, name: input.name, passwordHash },
    });
    const workspace = await tx.workspace.create({
      data: { name: input.workspaceName, slug },
    });
    await tx.membership.create({
      data: { userId: user.id, workspaceId: workspace.id, role: "OWNER" },
    });
    return { userId: user.id, workspaceId: workspace.id };
  });
}
