// src/app/(app)/invoices/new/page.tsx
import { Card, Empty, PageHeader } from "@/components/ui";
import { listClients } from "@/features/clients/service";
import { InvoiceForm } from "@/features/invoices/components/invoice-form";
import { can } from "@/lib/permissions";
import { requireContextOrRedirect } from "@/lib/session";

export default async function NewInvoicePage(): Promise<JSX.Element> {
  const ctx = await requireContextOrRedirect();
  if (!can(ctx.role, "invoice:write"))
    return <Empty>You do not have permission to create invoices.</Empty>;
  const { items } = await listClients(ctx, { limit: 100 });
  return (
    <>
      <PageHeader title="New invoice" />
      <Card>
        {items.length === 0 ? (
          <Empty>Add a client first.</Empty>
        ) : (
          <InvoiceForm
            clients={items.map((c) => ({
              id: c.id,
              name: c.name,
              currency: c.currency,
            }))}
          />
        )}
      </Card>
    </>
  );
}
