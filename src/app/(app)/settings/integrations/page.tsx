import {
  providerRecords,
  type ProviderRecord,
} from "@/features/integrations/records";
import Link from "next/link";
import { Card, PageHeader, Input, Textarea } from "@/components/ui";
import { ActionForm } from "@/components/action-form";
import { requireContext } from "@/lib/session";
import { assertManager } from "@/lib/manage";
import { withTenant } from "@/lib/db";
import {
  providers,
  credentials,
  providerSchema,
  type Provider,
} from "@/features/integrations/providers";
import { previewIntegration } from "@/features/integrations/service";
import {
  disconnectAction,
  slackAction,
  xeroAction,
  connectIntegrationAction,
} from "@/features/integrations/actions";
export default async function Integrations({
  searchParams,
}: {
  searchParams: Promise<{
    preview?: string;
    error?: string;
    connected?: string;
  }>;
}) {
  const ctx = await requireContext();
  await assertManager(ctx);
  const rows = await withTenant(ctx, (tx) =>
    tx.integration.findMany({ select: { provider: true, accountId: true } }),
  );
  const selected = providerSchema.safeParse((await searchParams).preview);
  let records: ProviderRecord[] = [];
  let previewError = "";
  if (selected.success) {
    try {
      records = providerRecords(
        selected.data,
        await previewIntegration(ctx, selected.data),
      );
    } catch (e) {
      previewError = e instanceof Error ? e.message : "Request failed";
    }
  }
  return (
    <div className="space-y-6">
      <PageHeader title="Integrations" />
      {(await searchParams).error && (
        <p role="alert">
          Authorization failed or expired. Check the registered callback URL,
          credentials and provider scopes, then reconnect.
        </p>
      )}
      {(await searchParams).connected && <p>Account connected.</p>}
      <p className="text-sm text-slate-600">
        Connect accounts to view upcoming meetings, channels and accounting
        invoices. Accounting previews are read-only; they do not reconcile or
        synchronize your books.
      </p>
      <div className="grid gap-4 md:grid-cols-2">
        {(Object.keys(providers) as Provider[]).map((p) => {
          const row = rows.find((r) => r.provider === p);
          const c = credentials(p);
          return (
            <Card key={p} title={providers[p].label}>
              <p className="mb-3">
                {row
                  ? "Connected"
                  : c.id && c.secret
                    ? "Ready to connect"
                    : "Administrator setup required"}
              </p>
              {c.id && c.secret && (
                <form action={connectIntegrationAction}>
                  <input type="hidden" name="provider" value={p} />
                  <button type="submit" className="text-brand-600 underline">
                    {row ? "Reconnect" : "Connect account"}
                  </button>
                </form>
              )}
              {row && (
                <>
                  <p className="my-3">
                    <Link
                      className="text-brand-600 underline"
                      href={`/settings/integrations?preview=${p}`}
                    >
                      Load recent records
                    </Link>
                  </p>
                  <ActionForm
                    action={disconnectAction}
                    submitLabel="Disconnect locally"
                  >
                    <input type="hidden" name="provider" value={p} />
                  </ActionForm>
                  {p === "xero" && (
                    <ActionForm
                      action={xeroAction}
                      submitLabel="Select organisation"
                    >
                      <Input
                        name="tenantId"
                        label="Tenant ID from authorized organisations"
                        defaultValue={row.accountId ?? ""}
                        required
                      />
                    </ActionForm>
                  )}
                </>
              )}
            </Card>
          );
        })}
        <Card title="Zapier">
          <p>
            Use a Catch Hook URL in Webhooks for triggers. Use your workspace
            API key for authenticated client, project and invoice actions.
          </p>
          <Link className="text-brand-600 underline" href="/settings/webhooks">
            Configure triggers
          </Link>
        </Card>
      </div>
      {selected.success && (
        <Card title="Recent provider records">
          {previewError ? (
            <p role="alert">{previewError}</p>
          ) : (
            <ul className="space-y-4">
              {records.map((r) => (
                <li key={r.id}>
                  <h3 className="font-medium">{r.title}</h3>
                  <p>
                    {r.detail} · {r.status}
                  </p>
                  <p className="break-all text-xs text-slate-500">{r.id}</p>
                </li>
              ))}
              {!records.length && <li>No records found.</li>}
            </ul>
          )}
        </Card>
      )}
      {rows.some((r) => r.provider === "slack") && (
        <Card title="Send a Slack message">
          <ActionForm action={slackAction} submitLabel="Send message">
            <Input label="Channel ID" name="channel" required />
            <Textarea label="Message" name="text" required />
          </ActionForm>
        </Card>
      )}
      <p className="text-xs text-slate-500">
        Disconnect removes locally stored tokens. Revoke the application in the
        provider account to remove its upstream authorization.
      </p>
    </div>
  );
}
