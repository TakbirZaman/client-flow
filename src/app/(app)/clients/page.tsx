// src/app/(app)/clients/page.tsx
import { ActionForm } from "@/components/action-form";
import { Card, Empty, Input, PageHeader } from "@/components/ui";
import {
  archiveClientAction,
  createClientAction,
} from "@/features/clients/actions";
import { listClients } from "@/features/clients/service";
import { Button } from "@/components/ui";
import { can } from "@/lib/permissions";
import { requireContextOrRedirect } from "@/lib/session";

export default async function ClientsPage(): Promise<JSX.Element> {
  const ctx = await requireContextOrRedirect();
  const { items } = await listClients(ctx, { limit: 50 });
  const canWrite = can(ctx.role, "client:write");
  return (
    <>
      <PageHeader title="Clients" />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          {items.length === 0 ? (
            <Empty>No clients yet. Add your first one.</Empty>
          ) : (
            <ul className="divide-y divide-slate-100">
              {items.map((c) => (
                <li
                  key={c.id}
                  className="flex items-center justify-between py-3 text-sm"
                >
                  <div>
                    <p className="font-medium">{c.name}</p>
                    <p className="text-slate-500">
                      {c.billingEmail} · {c.currency}
                      {c.hasTaxId ? " · tax ID on file" : ""}
                    </p>
                  </div>
                  {canWrite ? (
                    <form action={archiveClientAction}>
                      <input type="hidden" name="id" value={c.id} />
                      <Button
                        variant="danger"
                        type="submit"
                        className="px-2 py-0.5 text-xs"
                      >
                        Archive
                      </Button>
                    </form>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </Card>
        {canWrite ? (
          <Card title="Add client">
            <ActionForm
              action={createClientAction}
              submitLabel="Add client"
              resetOnSuccess
            >
              <Input label="Name" name="name" required />
              <Input
                label="Billing email"
                name="billingEmail"
                type="email"
                required
              />
              <Input
                label="Currency"
                name="currency"
                defaultValue="USD"
                maxLength={3}
              />
              <Input label="Tax ID (optional, stored encrypted)" name="taxId" />
            </ActionForm>
          </Card>
        ) : null}
      </div>
    </>
  );
}
