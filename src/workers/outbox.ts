import { z } from "zod";
import { prisma, withTenant } from "@/lib/db";
import { putOutbox } from "@/lib/outbox";
import { decryptField } from "@/lib/crypto";
import { deliver } from "@/features/webhooks/security";
import { processAutomationEvent } from "@/features/automations/engine";
import { sendEmail } from "./email";
import type { AutomationEvent, EmailJob } from "@/lib/queue";
export async function dispatchOutbox(): Promise<number> {
  const workspaces = await prisma.workspace.findMany({ select: { id: true } });
  let processed = 0;
  for (const w of workspaces) {
    const ctx = {
      workspaceId: w.id,
      userId: "system:outbox",
      role: "OWNER" as const,
    };
    for (let i = 0; i < 50; i++) {
      const job = await withTenant(ctx, async (tx) => {
        const ids = await tx.$queryRaw<
          { id: string }[]
        >`SELECT id FROM "Outbox" WHERE "completedAt" IS NULL AND attempts < 8 AND "availableAt" <= (NOW() AT TIME ZONE 'UTC') ORDER BY "createdAt" FOR UPDATE SKIP LOCKED LIMIT 1`;
        if (!ids[0]) return null;
        return tx.outbox.update({
          where: { id: ids[0].id },
          data: {
            attempts: { increment: 1 },
            availableAt: new Date(Date.now() + 60000),
          },
        });
      });
      if (!job) break;
      try {
        if (job.kind === "email")
          await sendEmail(job.payload as unknown as EmailJob, job.id);
        else if (job.kind === "event") {
          const event = job.payload as unknown as AutomationEvent;
          await processAutomationEvent(event);
          await withTenant(ctx, async (tx) => {
            const endpoints = await tx.webhookEndpoint.findMany({
              where: { enabled: true },
            });
            for (const e of endpoints)
              await putOutbox(
                tx,
                w.id,
                "webhook",
                {
                  endpointId: e.id,
                  body: JSON.stringify({
                    id: job.id,
                    type: event.trigger,
                    createdAt: job.createdAt.toISOString(),
                    data: event.payload,
                  }),
                },
                `${job.id}-${e.id}`,
              );
          });
        } else if (job.kind === "webhook") {
          const payload = z
            .object({ endpointId: z.string(), body: z.string() })
            .parse(job.payload);
          const endpoint = await withTenant(ctx, (tx) =>
            tx.webhookEndpoint.findUnique({
              where: { id: payload.endpointId },
            }),
          );
          if (endpoint?.enabled)
            await deliver(
              endpoint.url,
              decryptField(endpoint.secretEnc),
              job.id,
              payload.body,
            );
        } else throw new Error("Unknown job kind");
        await withTenant(ctx, (tx) =>
          tx.outbox.update({
            where: { id: job.id },
            data: { completedAt: new Date(), error: null },
          }),
        );
        processed++;
      } catch (error) {
        await withTenant(ctx, (tx) =>
          tx.outbox.update({
            where: { id: job.id },
            data: {
              error:
                error instanceof Error
                  ? error.message.slice(0, 160)
                  : "Delivery failed",
              availableAt: new Date(
                Date.now() + Math.min(3600000, 10000 * 2 ** job.attempts),
              ),
            },
          }),
        );
      }
    }
  }
  return processed;
}
