// src/app/(app)/invoices/page.tsx
import Link from "next/link";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";
import { isPaymentsReady } from "@/features/billing/service";
import { listInvoices } from "@/features/invoices/service";
import { formatMoney } from "@/lib/money";
import { can } from "@/lib/permissions";
import { requireContextOrRedirect } from "@/lib/session";

export default async function InvoicesPage(): Promise<JSX.Element> {
  const ctx = await requireContextOrRedirect();
  if (!can(ctx.role, "invoice:read"))
    return <Empty>You do not have access to invoices.</Empty>;
  const [{ items }, ready] = await Promise.all([
    listInvoices(ctx, { limit: 50 }),
    isPaymentsReady(ctx.workspaceId),
  ]);
  return (
    <>
      <PageHeader title="Invoices">
        <Link
          href="/invoices/new"
          className="rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700"
        >
          New invoice
        </Link>
      </PageHeader>
      {!ready ? (
        <p className="mb-4 rounded-md bg-amber-50 p-3 text-sm text-amber-800">
          Clients cannot pay online yet.{" "}
          <Link href="/settings/payments" className="font-medium underline">
            Set up payments
          </Link>
        </p>
      ) : null}
      <Card>
        {items.length === 0 ? (
          <Empty>No invoices yet.</Empty>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="pb-2">Number</th>
                <th className="pb-2">Client</th>
                <th className="pb-2">Due</th>
                <th className="pb-2">Status</th>
                <th className="pb-2 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((i) => (
                <tr key={i.id}>
                  <td className="py-2">
                    <Link
                      href={`/invoices/${i.id}`}
                      className="font-medium text-brand-600 hover:underline"
                    >
                      {i.number}
                    </Link>
                  </td>
                  <td>{i.clientName}</td>
                  <td>{i.dueDate.toISOString().slice(0, 10)}</td>
                  <td>
                    <Badge value={i.status} />
                  </td>
                  <td className="text-right tabular-nums">
                    {formatMoney(i.totalCents, i.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}
