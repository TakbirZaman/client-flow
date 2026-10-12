import { Card, PageHeader, Input } from "@/components/ui";
import { ActionForm } from "@/components/action-form";
import {
  createWebhookAction,
  deleteWebhookAction,
  retryDeliveryAction,
} from "@/features/webhooks/actions";
import { requireContext } from "@/lib/session";
import { assertManager } from "@/lib/manage";
import { withTenant } from "@/lib/db";
export default async function Webhooks() {
  const ctx = await requireContext();
  await assertManager(ctx);
  const data = await withTenant(ctx, async (tx) => ({
    endpoints: await tx.webhookEndpoint.findMany(),
    jobs: await tx.outbox.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
  }));
  return (
    <div className="space-y-6">
      <PageHeader title="Webhooks & delivery" />
      <Card title="Subscribe an endpoint">
        <p className="mb-4 text-sm">
          Receives INVOICE_PAID, INVOICE_OVERDUE and PROPOSAL_ACCEPTED. HTTPS
          required. Zapier Catch Hook URLs are supported. Verify the HMAC
          signature and deduplicate X-ClientFlow-Id. Delivery is at least once,
          with eight attempts.
        </p>
        <ActionForm action={createWebhookAction} submitLabel="Create endpoint">
          <Input label="Destination URL" name="url" type="url" required />
        </ActionForm>
        {data.endpoints.map((e) => (
          <div key={e.id} className="my-3">
            <p className="break-all">{e.url}</p>
            <ActionForm action={deleteWebhookAction} submitLabel="Remove">
              <input type="hidden" name="id" value={e.id} />
            </ActionForm>
          </div>
        ))}
      </Card>
      <Card title="Recent delivery jobs">
        <ul className="space-y-3">
          {data.jobs.map((j) => (
            <li key={j.id}>
              {j.kind} ·{" "}
              {j.completedAt
                ? "Delivered"
                : j.attempts >= 8
                  ? "Failed — action required"
                  : "Pending"}{" "}
              · {j.attempts} attempts {j.error && `· ${j.error}`}
              {!j.completedAt && j.attempts >= 8 && (
                <ActionForm action={retryDeliveryAction} submitLabel="Retry">
                  <input type="hidden" name="id" value={j.id} />
                </ActionForm>
              )}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
