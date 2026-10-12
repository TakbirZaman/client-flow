// src/app/(app)/invoices/[id]/page.tsx
import { notFound } from "next/navigation";
import { Badge, Button, Card, Empty, PageHeader } from "@/components/ui";
import { AiDraftPanel } from "@/features/ai/components/ai-draft-panel";
import { draftReminderAction, sendReminderAction } from "@/features/ai/actions";
import {
  sendInvoiceAction,
  voidInvoiceAction,
} from "@/features/invoices/actions";
import { getInvoice } from "@/features/invoices/service";
import { AppError } from "@/lib/errors";
import { formatMoney } from "@/lib/money";
import { can } from "@/lib/permissions";
import { requireContextOrRedirect } from "@/lib/session";

export default async function InvoicePage({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<JSX.Element> {
  const ctx = await requireContextOrRedirect();
  if (!can(ctx.role, "invoice:read"))
    return <Empty>You do not have access to invoices.</Empty>;
  const invoice = await getInvoice(ctx, (await params).id).catch(
    (error: unknown) => {
      if (error instanceof AppError && error.code === "NOT_FOUND") notFound();
      throw error;
    },
  );
  const money = (cents: number): string => formatMoney(cents, invoice.currency);
  const open = invoice.status !== "PAID" && invoice.status !== "VOID";

  return (
    <>
      <PageHeader title={`Invoice ${invoice.number}`}>
        <div className="flex items-center gap-2">
          <Badge value={invoice.status} />
          <a
            href={`/invoices/${invoice.id}/pdf`}
            className="rounded-md px-3 py-1.5 text-sm ring-1 ring-slate-300 hover:bg-slate-50"
          >
            Download PDF
          </a>
          {open ? (
            <form action={sendInvoiceAction}>
              <input type="hidden" name="id" value={invoice.id} />
              <Button type="submit">
                {invoice.status === "DRAFT" ? "Send to client" : "Resend"}
              </Button>
            </form>
          ) : null}
          {open ? (
            <form action={voidInvoiceAction}>
              <input type="hidden" name="id" value={invoice.id} />
              <Button variant="danger" type="submit">
                Void
              </Button>
            </form>
          ) : null}
        </div>
      </PageHeader>
      <Card>
        <p className="mb-4 text-sm text-slate-600">
          {invoice.clientName} · issued{" "}
          {invoice.issueDate.toISOString().slice(0, 10)} · due{" "}
          {invoice.dueDate.toISOString().slice(0, 10)}
        </p>
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase text-slate-500">
            <tr>
              <th className="pb-2">Description</th>
              <th className="pb-2 text-right">Qty</th>
              <th className="pb-2 text-right">Unit</th>
              <th className="pb-2 text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {invoice.items.map((it) => (
              <tr key={it.id}>
                <td className="py-2">{it.description}</td>
                <td className="text-right">{it.quantity}</td>
                <td className="text-right tabular-nums">
                  {money(it.unitPriceCents)}
                </td>
                <td className="text-right tabular-nums">
                  {money(Math.round(it.quantity * it.unitPriceCents))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <dl className="mt-4 ml-auto w-56 space-y-1 text-sm">
          <div className="flex justify-between">
            <dt>Subtotal</dt>
            <dd className="tabular-nums">{money(invoice.subtotalCents)}</dd>
          </div>
          <div className="flex justify-between">
            <dt>Tax</dt>
            <dd className="tabular-nums">{money(invoice.taxCents)}</dd>
          </div>
          <div className="flex justify-between border-t pt-1 font-semibold">
            <dt>Total</dt>
            <dd className="tabular-nums">{money(invoice.totalCents)}</dd>
          </div>
          <div className="flex justify-between text-slate-500">
            <dt>Paid</dt>
            <dd className="tabular-nums">{money(invoice.paidCents)}</dd>
          </div>
        </dl>
        {invoice.notes ? (
          <p className="mt-4 text-sm text-slate-600">{invoice.notes}</p>
        ) : null}
      </Card>
      {invoice.status === "SENT" ||
      invoice.status === "VIEWED" ||
      invoice.status === "OVERDUE" ? (
        <div className="mt-6">
          <AiDraftPanel
            title="Payment reminder"
            hint="Tone is suggested from how overdue the invoice is. A secure pay link is added automatically."
            generate={draftReminderAction.bind(null, invoice.id)}
            send={sendReminderAction.bind(null, invoice.id)}
            sendLabel="Send reminder"
            options={{
              label: "Tone",
              choices: [
                { label: "Polite", value: "polite" },
                { label: "Firm", value: "firm" },
                { label: "Final notice", value: "final" },
              ],
            }}
          />
        </div>
      ) : null}
    </>
  );
}
