// src/features/auth/two-factor.ts
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import QRCode from "qrcode";
import { prisma } from "@/lib/db";
import { getConfig } from "@/lib/config";
import { decryptField, encryptField, sha256 } from "@/lib/crypto";
import { conflict, forbidden } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import {
  base32Encode,
  generateSecret,
  otpauthUrl,
  verifyTotp,
} from "@/lib/totp";
import type { AuthUser } from "@/features/auth/service";

const PENDING_TTL_MS = 5 * 60 * 1000;
const RECOVERY_RE = /^[a-z2-7]{5}-?[a-z2-7]{5}$/i;

// ---------- pending-login token (between password step and code step) ----------

function sign(payload: string): string {
  return createHmac("sha256", getConfig().AUTH_SECRET)
    .update(`2fa:${payload}`)
    .digest("base64url");
}

/** `userId.expiry.signature`, HMAC-signed, 5 minutes. Proves the password step passed; grants nothing else. */
export function createPendingToken(
  userId: string,
  now: number = Date.now(),
): string {
  const payload = `${userId}.${now + PENDING_TTL_MS}`;
  return `${payload}.${sign(payload)}`;
}

export function readPendingToken(
  token: string,
  now: number = Date.now(),
): string | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [userId, expiry, signature] = parts as [string, string, string];
  const expected = Buffer.from(sign(`${userId}.${expiry}`));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual))
    return null;
  if (Number(expiry) < now) return null;
  return userId;
}

// ---------- recovery codes ----------

const normaliseRecovery = (code: string): string =>
  code.toLowerCase().replace("-", "");

function newRecoveryCodes(count = 8): { plain: string[]; hashes: string[] } {
  const plain = Array.from({ length: count }, () => {
    const raw = base32Encode(randomBytes(7)).slice(0, 10).toLowerCase();
    return `${raw.slice(0, 5)}-${raw.slice(5)}`;
  });
  return { plain, hashes: plain.map((c) => sha256(normaliseRecovery(c))) };
}

async function consumeRecoveryCode(
  userId: string,
  code: string,
): Promise<boolean> {
  // Single conditional UPDATE: a code can be spent exactly once, even under concurrency.
  const { count } = await prisma.recoveryCode.updateMany({
    where: { userId, codeHash: sha256(normaliseRecovery(code)), usedAt: null },
    data: { usedAt: new Date() },
  });
  return count === 1;
}

/** Accepts a TOTP code (replay-protected) or a one-time recovery code. */
async function verifySecondFactor(
  user: {
    id: string;
    totpSecretEnc: string | null;
    totpEnabledAt: Date | null;
  },
  input: string,
): Promise<boolean> {
  if (!user.totpSecretEnc || !user.totpEnabledAt) return false;
  const code = input.trim();
  if (RECOVERY_RE.test(code)) return consumeRecoveryCode(user.id, code);
  const step = verifyTotp(decryptField(user.totpSecretEnc), code);
  if (step === null) return false;
  const { count } = await prisma.user.updateMany({
    where: {
      id: user.id,
      OR: [{ totpLastStep: null }, { totpLastStep: { lt: step } }],
    },
    data: { totpLastStep: step },
  });
  return count === 1; // 0 => this code (or an older one) was already used
}

// ---------- login ----------

export async function userHasTwoFactor(email: string): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: { email },
    select: { totpEnabledAt: true },
  });
  return Boolean(user?.totpEnabledAt);
}

/** Second step of login. Rate limited per user: 5 attempts / 5 minutes. */
export async function completeTwoFactorLogin(
  pending: string,
  code: string,
): Promise<AuthUser | null> {
  const userId = readPendingToken(pending);
  if (!userId) return null;
  const limit = await rateLimit(`totp:${userId}`, 5, 300);
  if (!limit.ok) return null;
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || !(await verifySecondFactor(user, code))) return null;
  return { id: user.id, email: user.email, name: user.name };
}

// ---------- settings: setup / confirm / disable ----------

export interface TwoFactorStatus {
  enabled: boolean;
  setup: { secret: string; qrDataUrl: string } | null;
  recoveryCodesLeft: number;
}

export async function getTwoFactorStatus(
  userId: string,
): Promise<TwoFactorStatus> {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const left = user.totpEnabledAt
    ? await prisma.recoveryCode.count({ where: { userId, usedAt: null } })
    : 0;
  if (user.totpEnabledAt || !user.totpSecretEnc)
    return {
      enabled: Boolean(user.totpEnabledAt),
      setup: null,
      recoveryCodesLeft: left,
    };
  const secret = decryptField(user.totpSecretEnc);
  const qrDataUrl = await QRCode.toDataURL(
    otpauthUrl({ secret, account: user.email, issuer: "ClientFlow" }),
    { margin: 1, width: 192 },
  );
  return { enabled: false, setup: { secret, qrDataUrl }, recoveryCodesLeft: 0 };
}

export async function beginTwoFactorSetup(userId: string): Promise<void> {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { totpEnabledAt: true },
  });
  if (user.totpEnabledAt)
    throw conflict("Two-factor authentication is already on");
  await prisma.user.update({
    where: { id: userId },
    data: { totpSecretEnc: encryptField(generateSecret()), totpLastStep: null },
  });
}

/** Verifies the first code, switches 2FA on, and returns recovery codes (shown once, stored hashed). */
export async function confirmTwoFactorSetup(
  userId: string,
  code: string,
): Promise<string[]> {
  const limit = await rateLimit(`totp-setup:${userId}`, 10, 300);
  if (!limit.ok) throw forbidden("Too many attempts. Wait a few minutes.");
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (user.totpEnabledAt || !user.totpSecretEnc)
    throw conflict("Start setup first");
  const step = verifyTotp(decryptField(user.totpSecretEnc), code.trim());
  if (step === null)
    throw forbidden(
      "That code is not valid. Check the time on your phone and try again.",
    );
  const { plain, hashes } = newRecoveryCodes();
  await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: { totpEnabledAt: new Date(), totpLastStep: step },
    }),
    prisma.recoveryCode.deleteMany({ where: { userId } }),
    prisma.recoveryCode.createMany({
      data: hashes.map((codeHash) => ({ userId, codeHash })),
    }),
  ]);
  return plain;
}

export async function disableTwoFactor(
  userId: string,
  code: string,
): Promise<void> {
  const limit = await rateLimit(`totp-disable:${userId}`, 5, 300);
  if (!limit.ok) throw forbidden("Too many attempts. Wait a few minutes.");
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (!(await verifySecondFactor(user, code)))
    throw forbidden("That code is not valid.");
  await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: { totpSecretEnc: null, totpEnabledAt: null, totpLastStep: null },
    }),
    prisma.recoveryCode.deleteMany({ where: { userId } }),
  ]);
}
