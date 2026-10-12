// tests/unit/totp.test.ts
import { beforeAll, describe, expect, it } from "vitest";
import {
  base32Decode,
  base32Encode,
  generateSecret,
  hotp,
  otpauthUrl,
  verifyTotp,
} from "@/lib/totp";

// RFC 6238 Appendix B (SHA-1). Secret "12345678901234567890"; the RFC lists 8-digit codes,
// the 6-digit codes are the last six digits of those.
const SECRET = base32Encode(Buffer.from("12345678901234567890"));
const VECTORS: [number, string][] = [
  [59, "287082"],
  [1111111109, "081804"],
  [1111111111, "050471"],
  [1234567890, "005924"],
  [2000000000, "279037"],
];

describe("TOTP (RFC 6238 vectors)", () => {
  it("encodes the RFC secret as the well-known base32 string", () => {
    expect(SECRET).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
  });

  it.each(VECTORS)("code at t=%i is %s", (t, expected) => {
    expect(hotp(base32Decode(SECRET), Math.floor(t / 30))).toBe(expected);
    expect(verifyTotp(SECRET, expected, t * 1000)).toBe(Math.floor(t / 30));
  });

  it("tolerates one step of clock drift, but not two", () => {
    const t = 1234567890 * 1000;
    expect(verifyTotp(SECRET, "005924", t + 30_000)).not.toBeNull();
    expect(verifyTotp(SECRET, "005924", t + 90_000)).toBeNull();
  });

  it("rejects malformed or wrong codes", () => {
    expect(verifyTotp(SECRET, "12345", 59_000)).toBeNull();
    expect(verifyTotp(SECRET, "abcdef", 59_000)).toBeNull();
    expect(verifyTotp(SECRET, "000000", 59_000)).toBeNull();
  });

  it("round-trips base32 and generates 160-bit secrets", () => {
    const buf = Buffer.from([1, 2, 3, 250, 251, 252, 0, 255]);
    expect(base32Decode(base32Encode(buf))).toEqual(buf);
    expect(base32Decode(generateSecret())).toHaveLength(20);
  });

  it("builds a standard otpauth URL", () => {
    const url = otpauthUrl({
      secret: "ABC",
      account: "a@b.co",
      issuer: "ClientFlow",
    });
    expect(url).toBe(
      "otpauth://totp/ClientFlow:a%40b.co?secret=ABC&issuer=ClientFlow&algorithm=SHA1&digits=6&period=30",
    );
  });
});

describe("pending-login token", () => {
  beforeAll(() => {
    Object.assign(process.env, {
      APP_URL: "http://localhost:3000",
      DATABASE_URL: "postgresql://x",
      REDIS_URL: "redis://x",
      AUTH_SECRET: "a".repeat(40),
      FIELD_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
      STRIPE_SECRET_KEY: "s",
      STRIPE_WEBHOOK_SECRET: "s",
      RESEND_API_KEY: "r",
      EMAIL_FROM: "a@b.c",
      S3_BUCKET: "b",
      ANTHROPIC_API_KEY: "k",
    });
  });

  it("round-trips, expires, and rejects tampering", async () => {
    const { createPendingToken, readPendingToken } = await import(
      "@/features/auth/two-factor"
    );
    const now = 1_700_000_000_000;
    const token = createPendingToken("user_123", now);
    expect(readPendingToken(token, now + 1000)).toBe("user_123");
    expect(readPendingToken(token, now + 6 * 60_000)).toBeNull(); // expired after 5 minutes
    const [, exp, sig] = token.split(".") as [string, string, string];
    expect(readPendingToken(`other_user.${exp}.${sig}`, now)).toBeNull(); // swapped user id
    expect(readPendingToken(`${token}x`, now)).toBeNull();
    expect(readPendingToken("garbage", now)).toBeNull();
  });
});
