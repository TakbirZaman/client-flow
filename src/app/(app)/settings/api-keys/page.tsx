// src/app/(app)/settings/api-keys/page.tsx
import { ActionForm } from "@/components/action-form";
import { Button, Card, Empty, Input, PageHeader } from "@/components/ui";
import {
  createApiKeyAction,
  revokeApiKeyAction,
} from "@/features/api-keys/actions";
import { listApiKeys } from "@/features/api-keys/service";
import { requireContextOrRedirect } from "@/lib/session";

export default async function ApiKeysPage(): Promise<JSX.Element> {
  const ctx = await requireContextOrRedirect();
  if (ctx.role !== "OWNER" && ctx.role !== "ADMIN")
    return <Empty>Only owners and admins can manage API keys.</Empty>;
  const keys = await listApiKeys(ctx);
  return (
    <>
      <PageHeader title="API keys" />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          {keys.length === 0 ? (
            <Empty>No API keys yet.</Empty>
          ) : (
            <ul className="divide-y divide-slate-100">
              {keys.map((k) => (
                <li
                  key={k.id}
                  className="flex items-center justify-between py-3 text-sm"
                >
                  <div>
                    <p className="font-medium">{k.name}</p>
                    <p className="font-mono text-xs text-slate-500">
                      {k.prefix}… ·{" "}
                      {k.lastUsedAt
                        ? `used ${k.lastUsedAt.toISOString().slice(0, 10)}`
                        : "never used"}
                    </p>
                  </div>
                  <form action={revokeApiKeyAction}>
                    <input type="hidden" name="id" value={k.id} />
                    <Button
                      variant="danger"
                      type="submit"
                      className="px-2 py-0.5 text-xs"
                    >
                      Revoke
                    </Button>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Create key">
          <ActionForm
            action={createApiKeyAction}
            submitLabel="Create key"
            resetOnSuccess
          >
            <Input label="Name" name="name" placeholder="Zapier" required />
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
