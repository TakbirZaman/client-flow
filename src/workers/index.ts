// src/workers/index.ts
import { dispatchOutbox } from "./outbox";
import { Queue, Worker } from "bullmq";
import { getConfig } from "@/lib/config";
import { logger } from "@/lib/logger";
import { createRedis } from "@/lib/redis";
import {
  AUTOMATION_QUEUE,
  EMAIL_QUEUE,
  type AutomationEvent,
  type EmailJob,
} from "@/lib/queue";
import { processAutomationEvent } from "@/features/automations/engine";
import { markOverdueInvoices } from "@/features/invoices/service";
import { sendEmail } from "@/workers/email";

const MAINTENANCE_QUEUE = "maintenance";

export async function startWorkers() {
  getConfig(); // refuse to boot on bad env
  const connection = createRedis();

  const emailWorker = new Worker<EmailJob>(
    EMAIL_QUEUE,
    async (job) => sendEmail(job.data),
    {
      connection,
      concurrency: 5,
    },
  );

  const automationWorker = new Worker<AutomationEvent>(
    AUTOMATION_QUEUE,
    async (job) => {
      const fired = await processAutomationEvent(job.data);
      logger.info(
        { trigger: job.data.trigger, entityId: job.data.entityId, fired },
        "automation event processed",
      );
    },
    { connection, concurrency: 5 },
  );

  const maintenance = new Queue(MAINTENANCE_QUEUE, {
    connection,
    defaultJobOptions: { removeOnComplete: 100, removeOnFail: 1000 },
  });
  await maintenance.upsertJobScheduler(
    "overdue-sweep",
    { every: 60 * 60 * 1000 },
    { name: "overdue" },
  );
  await maintenance.upsertJobScheduler(
    "outbox",
    { every: 10000 },
    { name: "outbox" },
  );
  const maintenanceWorker = new Worker(
    MAINTENANCE_QUEUE,
    async (job) => {
      if (job.name === "outbox") await dispatchOutbox();
      if (job.name === "overdue") {
        const count = await markOverdueInvoices();
        logger.info({ count }, "overdue sweep complete");
      }
    },
    { connection },
  );

  for (const worker of [emailWorker, automationWorker, maintenanceWorker]) {
    worker.on("failed", (job, err) =>
      logger.error({ jobId: job?.id, queue: worker.name, err }, "job failed"),
    );
  }
  const heartbeat = async () => {
    try {
      await connection.set(
        "clientflow:worker:heartbeat",
        String(Date.now()),
        "EX",
        45,
      );
    } catch (error) {
      logger.error({ err: error }, "worker heartbeat failed");
    }
  };
  await heartbeat();
  const heartbeatTimer = setInterval(() => void heartbeat(), 10000);
  logger.info("worker started");
  let stopping = false;

  const shutdown = async (): Promise<void> => {
    if (stopping) return;
    stopping = true;
    clearInterval(heartbeatTimer);
    await Promise.all([
      emailWorker.close(),
      automationWorker.close(),
      maintenanceWorker.close(),
      maintenance.close(),
    ]);
    await connection.quit();
  };
  return { close: shutdown };
}
