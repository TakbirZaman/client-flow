// src/lib/config.ts
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  APP_URL: z.string().url(),
  DATABASE_URL: z.string().min(1),
  DIRECT_URL: z.string().min(1).optional(),
  REDIS_URL: z.string().min(1),
  AUTH_SECRET: z.string().min(32),
  FIELD_ENCRYPTION_KEY: z
    .string()
    .refine(
      (v) => Buffer.from(v, "base64").length === 32,
      "must be base64 of exactly 32 bytes",
    ),
  STRIPE_SECRET_KEY: z.string().default(""),
  STRIPE_WEBHOOK_SECRET: z.string().default(""),
  RESEND_API_KEY: z.string().default(""),
  EMAIL_FROM: z.string().min(3).default("ClientFlow <noreply@example.com>"),
  S3_BUCKET: z.string().default(""),
  ANTHROPIC_API_KEY: z.string().default(""),
  AI_MODEL_FAST: z.string().min(1).optional(),
  AI_MODEL_QUALITY: z.string().min(1).optional(),
}).superRefine((config, context) => {
  const appUrl = new URL(config.APP_URL);
  if (appUrl.username || appUrl.password) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["APP_URL"], message: "must not contain URL credentials" });
  }
  if (config.NODE_ENV === "production" && appUrl.protocol !== "https:") {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["APP_URL"], message: "must use HTTPS in production" });
  }
});

export type AppConfig = z.infer<typeof envSchema>;

let cached: AppConfig | undefined;

/** Validates env once. Called at boot (instrumentation.ts) so the app refuses to start if misconfigured. */
export function getConfig(): AppConfig {
  if (cached) return cached;
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const fields = Object.keys(parsed.error.flatten().fieldErrors).join(", ");
    throw new Error(`Invalid environment configuration. Fix: ${fields}`);
  }
  cached = parsed.data;
  return cached;
}
