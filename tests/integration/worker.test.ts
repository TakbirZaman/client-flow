import { describe, it, expect, vi } from "vitest";
import { prisma, withTenant } from "@/lib/db";
import { redis, createRedis } from "@/lib/redis";
import { putEmail } from "@/lib/outbox";
import { GET as readiness } from "@/app/api/health/ready/route";
import { startWorkers } from "@/workers/index";
import { Queue } from "bullmq";
async function until(test: () => Promise<boolean>, timeout = 15000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await test()) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("Worker did not reach expected state");
}
describe.skipIf(!process.env.DATABASE_URL || !process.env.REDIS_URL)(
  "running worker",
  () => {
    it("runs scheduled jobs, retries email with stable keys, exposes health and closes cleanly", async () => {
      const originalFetch = globalThis.fetch;
      const keys: string[] = [];
      const fetch = vi
        .spyOn(globalThis, "fetch")
        .mockImplementation(async (url, options) => {
          if (String(url) !== "https://api.resend.com/emails")
            return originalFetch(url, options);
          const body = JSON.parse(options?.body as string);
          if (body.to !== "worker@example.test")
            return Response.json({ id: "other_test" });
          keys.push(new Headers(options?.headers).get("Idempotency-Key")!);
          return keys.length === 1
            ? new Response("{}", { status: 503 })
            : Response.json({ id: "email_test" });
        });
      const ws = await prisma.workspace.create({
        data: { name: "Worker test", slug: `worker-${Date.now()}` },
      });
      const ctx = {
        workspaceId: ws.id,
        userId: "system:test",
        role: "OWNER" as const,
      };
      const invoiceId = await withTenant(ctx, async (tx) => {
        const client = await tx.client.create({
          data: {
            workspaceId: ws.id,
            name: "Test",
            billingEmail: "worker@example.test",
          },
        });
        const invoice = await tx.invoice.create({
          data: {
            workspaceId: ws.id,
            clientId: client.id,
            number: "WORKER-1",
            status: "SENT",
            dueDate: new Date(0),
            subtotalCents: 100,
            taxCents: 0,
            totalCents: 100,
          },
        });
        await putEmail(
          ws.id,
          { to: "worker@example.test", subject: "Local fixture", html: "Test" },
          tx,
          `worker-${ws.id}`,
        );
        return invoice.id;
      });
      await redis.del("clientflow:worker:heartbeat");
      expect((await readiness()).status).toBe(503);
      const connection = createRedis();
      const queue = new Queue("maintenance", { connection });
      const worker = await startWorkers();
      try {
        expect((await readiness()).status).toBe(200);
        expect((await queue.getJobSchedulers()).map((s) => s.key)).toEqual(
          expect.arrayContaining(["overdue-sweep", "outbox"]),
        );
        await queue.add("overdue", {});
        await queue.add("outbox", {});
        await until(async () =>
          Boolean(
            (
              await withTenant(ctx, (tx) =>
                tx.outbox.findUnique({
                  where: { dedupeKey: `worker-${ws.id}` },
                }),
              )
            )?.error,
          ),
        );
        const failed = await withTenant(ctx, (tx) =>
          tx.outbox.findUniqueOrThrow({
            where: { dedupeKey: `worker-${ws.id}` },
          }),
        );
        expect(failed.completedAt).toBeNull();
        expect(failed.availableAt.getTime()).toBeGreaterThan(Date.now());
        await withTenant(ctx, (tx) =>
          tx.outbox.update({
            where: { id: failed.id },
            data: { availableAt: new Date(0) },
          }),
        );
        await queue.add("outbox", {});
        await until(async () =>
          Boolean(
            (
              await withTenant(ctx, (tx) =>
                tx.outbox.findUnique({ where: { id: failed.id } }),
              )
            )?.completedAt,
          ),
        );
        expect(keys).toHaveLength(2);
        expect(keys[0]).toBe(keys[1]);
        expect(keys[0]).toBe(failed.id);
        expect(
          (
            await withTenant(ctx, (tx) =>
              tx.invoice.findUniqueOrThrow({ where: { id: invoiceId } }),
            )
          ).status,
        ).toBe("OVERDUE");
      } finally {
        await worker.close();
        await queue.close();
        await connection.quit();
        fetch.mockRestore();
      }
      await redis.del("clientflow:worker:heartbeat");
      expect((await readiness()).status).toBe(503);
    }, 30000);
  },
);
