import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { withTenant, type Tx } from "@/lib/db";
import type { AutomationEvent, EmailJob } from "@/lib/queue";
export async function putOutbox(
  tx: Tx,
  workspaceId: string,
  kind: string,
  payload: Prisma.InputJsonValue,
  dedupeKey: string = randomUUID(),
) {
  await tx.outbox.upsert({
    where: { dedupeKey },
    update: {},
    create: { workspaceId, kind, payload, dedupeKey, availableAt: new Date() },
  });
}
export async function putEvent(tx: Tx, event: AutomationEvent) {
  await putOutbox(
    tx,
    event.workspaceId,
    "event",
    event as unknown as Prisma.InputJsonValue,
    `event-${event.workspaceId}-${event.trigger}-${event.entityId}`,
  );
}
export async function putEmail(
  workspaceId: string,
  job: EmailJob,
  tx?: Tx,
  key?: string,
) {
  const write = (t: Tx) =>
    putOutbox(
      t,
      workspaceId,
      "email",
      job as unknown as Prisma.InputJsonValue,
      key,
    );
  if (tx) await write(tx);
  else
    await withTenant(
      { workspaceId, userId: "system:email", role: "OWNER" },
      write,
    );
}
