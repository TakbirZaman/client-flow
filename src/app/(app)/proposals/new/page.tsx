// src/app/(app)/proposals/new/page.tsx
import { Card, Empty, PageHeader } from "@/components/ui";
import { listClients } from "@/features/clients/service";
import { ProposalForm } from "@/features/proposals/components/proposal-form";
import { can } from "@/lib/permissions";
import { requireContextOrRedirect } from "@/lib/session";

export default async function NewProposalPage(): Promise<JSX.Element> {
  const ctx = await requireContextOrRedirect();
  if (!can(ctx.role, "proposal:write"))
    return <Empty>You do not have permission to create proposals.</Empty>;
  const { items } = await listClients(ctx, { limit: 100 });
  return (
    <>
      <PageHeader title="New proposal" />
      <Card>
        {items.length === 0 ? (
          <Empty>Add a client first.</Empty>
        ) : (
          <ProposalForm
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
