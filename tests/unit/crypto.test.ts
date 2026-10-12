// tests/unit/crypto.test.ts
import { beforeAll, describe, expect, it } from "vitest";

beforeAll(() => {
  process.env.FIELD_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  process.env.APP_URL = "http://localhost:3000";
  process.env.DATABASE_URL = "postgresql://x";
  process.env.REDIS_URL = "redis://x";
  process.env.AUTH_SECRET = "a".repeat(32);
  process.env.STRIPE_SECRET_KEY = "sk_test";
  process.env.STRIPE_WEBHOOK_SECRET = "whsec";
  process.env.RESEND_API_KEY = "re";
  process.env.EMAIL_FROM = "a@b.c";
  process.env.S3_BUCKET = "b";
  process.env.ANTHROPIC_API_KEY = "k";
});

describe("field encryption", () => {
  it("round-trips and uses a fresh IV each time", async () => {
    const { decryptField, encryptField } = await import("@/lib/crypto");
    const a = encryptField("DE123456789");
    const b = encryptField("DE123456789");
    expect(a).not.toBe(b);
    expect(decryptField(a)).toBe("DE123456789");
  });

  it("rejects tampered ciphertext", async () => {
    const { decryptField, encryptField } = await import("@/lib/crypto");
    const [iv, tag, enc] = encryptField("secret").split(".");
    const tampered = [iv, tag, Buffer.from("zzzz").toString("base64")].join(
      ".",
    );
    expect(() => decryptField(tampered)).toThrow();
    expect(enc).toBeTruthy();
  });
});
