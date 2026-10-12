// src/workers/email.ts
import { getConfig } from "@/lib/config";
import type { EmailJob } from "@/lib/queue";

export async function sendEmail(
  job: EmailJob,
  idempotencyKey?: string,
): Promise<void> {
  const config = getConfig();
  if (!config.RESEND_API_KEY)
    throw new Error("Email provider is not configured");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    signal: AbortSignal.timeout(10000),
    headers: {
      Authorization: `Bearer ${config.RESEND_API_KEY}`,
      "Content-Type": "application/json",
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
    },
    body: JSON.stringify({
      from: config.EMAIL_FROM,
      to: job.to,
      subject: job.subject,
      html: job.html,
    }),
  });
  // Throwing makes BullMQ retry with exponential backoff.
  if (!res.ok) throw new Error(`Resend responded ${res.status}`);
}
