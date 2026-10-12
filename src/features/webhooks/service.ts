import { z } from "zod";
import { withTenant } from "@/lib/db";
import { assertManager } from "@/lib/manage";
import { audit } from "@/lib/audit";
import { encryptField, randomToken } from "@/lib/crypto";
import { webhookUrl } from "./security";
import { conflict } from "@/lib/errors";
import type { WorkspaceContext } from "@/types";
export async function createWebhook(ctx: WorkspaceContext, raw: string) {
  await assertManager(ctx);
  const url = z.string().url().max(2000).parse(raw);
  try {
    webhookUrl(url);
  } catch {
    throw conflict("Use a public HTTPS URL on port 443");
  }
  const secret = randomToken(32);
  await withTenant(ctx, async (tx) => {
    if ((await tx.webhookEndpoint.count()) >= 10)
      throw conflict("Maximum 10 endpoints");
    const row = await tx.webhookEndpoint.create({
      data: {
        workspaceId: ctx.workspaceId,
        url,
        secretEnc: encryptField(secret),
      },
    });
    await audit(tx, ctx, "webhook.create", "WebhookEndpoint", row.id);
  });
  return secret;
}
export async function deleteWebhook(ctx: WorkspaceContext, id: string) {
  await assertManager(ctx);
  await withTenant(ctx, async (tx) => {
    await tx.webhookEndpoint.deleteMany({ where: { id } });
    await audit(tx, ctx, "webhook.delete", "WebhookEndpoint", id);
  });
}
export async function retryDelivery(ctx: WorkspaceContext, id: string) {
  await assertManager(ctx);
  await withTenant(ctx, (tx) =>
    tx.outbox.updateMany({
      where: { id, completedAt: null, attempts: { gte: 8 } },
      data: { attempts: 0, availableAt: new Date(), error: null },
    }),
  );
}
