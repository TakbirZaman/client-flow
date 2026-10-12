// src/lib/crypto.ts
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import { getConfig } from "@/lib/config";

const key = (): Buffer =>
  Buffer.from(getConfig().FIELD_ENCRYPTION_KEY, "base64");

/** AES-256-GCM field-level encryption (tax IDs). Format: iv.tag.ciphertext (base64). */
export function encryptField(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), enc]
    .map((b) => b.toString("base64"))
    .join(".");
}

export function decryptField(payload: string): string {
  const [iv, tag, enc] = payload
    .split(".")
    .map((p) => Buffer.from(p, "base64"));
  if (!iv || !tag || !enc) throw new Error("Malformed encrypted field");
  const decipher = createDecipheriv("aes-256-gcm", key(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(enc), decipher.final()]).toString(
    "utf8",
  );
}

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/** URL-safe random secret for portal links and API keys. */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}
