// src/lib/queue.ts
import { Queue } from "bullmq";
import { redis } from "@/lib/redis";

export interface EmailJob {
  to: string;
  subject: string;
  html: string;
}

export const EMAIL_QUEUE = "email";

let emailQueue: Queue<EmailJob> | undefined;

function getEmailQueue(): Queue<EmailJob> {
  emailQueue ??= new Queue<EmailJob>(EMAIL_QUEUE, {
    connection: redis,
    defaultJobOptions: {
      attempts: 5,
      backoff: { type: "exponential", delay: 5_000 },
      removeOnComplete: 1000,
    },
  });
  return emailQueue;
}

export async function enqueueEmail(job: EmailJob): Promise<void> {
  await getEmailQueue().add("send", job);
}

export type EventValue = string | number;

/** Flat, serialisable event. Worker evaluates automations against `payload`. */
export interface AutomationEvent {
  workspaceId: string;
  trigger: "INVOICE_OVERDUE" | "INVOICE_PAID" | "PROPOSAL_ACCEPTED";
  entityType: "Invoice" | "Proposal";
  entityId: string;
  clientEmail: string;
  payload: Record<string, EventValue>;
}

export const AUTOMATION_QUEUE = "automations";

let automationQueue: Queue<AutomationEvent> | undefined;

export async function enqueueAutomationEvent(
  event: AutomationEvent,
): Promise<void> {
  automationQueue ??= new Queue<AutomationEvent>(AUTOMATION_QUEUE, {
    connection: redis,
    defaultJobOptions: {
      attempts: 5,
      backoff: { type: "exponential", delay: 5_000 },
      removeOnComplete: 1000,
    },
  });
  await automationQueue.add("event", event);
}
