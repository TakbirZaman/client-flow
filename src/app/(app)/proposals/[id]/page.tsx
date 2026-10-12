// src/app/(app)/proposals/[id]/page.tsx
import { notFound } from "next/navigation";
import { Badge, Button, Card, PageHeader } from "@/components/ui";
import {
  invoiceFromProposalAction,
  sendProposalAction,
} from "@/features/proposals/actions";
import { getProposal } from "@/features/proposals/service";
import { AppError } from "@/lib/errors";
import { formatMoney } from "@/lib/money";
import { can } from "@/lib/permissions";
import { requireContextOrRedirect } from "@/lib/session";

export default async function ProposalPage({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<JSX.Element> {
  const ctx = await requireContextOrRedirect();
  const p = await getProposal(ctx, (await params).id).catch(
    (error: unknown) => {
      if (error instanceof AppError && error.code === "NOT_FOUND") notFound();
      throw error;
    },
  );
  const money = (c: number): string => formatMoney(c, p.currency);
  const canWrite = can(ctx.role, "proposal:write");
  const canInvoice = can(ctx.role, "invoice:write");

  return (
    <>
      <PageHeader title={p.title}>
        <div className="flex items-center gap-2">
          <Badge value={p.status} />
          {canWrite && (p.status === "DRAFT" || p.status === "SENT") ? (
            <form action={sendProposalAction}>
              <input type="hidden" name="id" value={p.id} />
              <Button type="submit">
                {p.status === "DRAFT" ? "Send for signature" : "Resend"}
              </Button>
            </form>
          ) : null}
          {p.contract ? (
            <a
              href={`/proposals/${p.id}/pdf`}
              className="rounded-md px-3 py-1.5 text-sm ring-1 ring-slate-300 hover:bg-slate-50"
            >
              Signed contract (PDF)
            </a>
          ) : null}
          {p.status === "ACCEPTED" && canInvoice ? (
            <form action={invoiceFromProposalAction}>
              <input type="hidden" name="id" value={p.id} />
              <Button type="submit">Create invoice</Button>
            </form>
          ) : null}
        </div>
      </PageHeader>

      <Card className="space-y-5">
        <p className="text-sm text-slate-500">For {p.clientName}</p>
        {p.content.sections.map((s, i) => (
          <div key={i}>
            <h3 className="font-semibold">{s.heading}</h3>
            <p className="whitespace-pre-wrap text-sm text-slate-700">
              {s.body}
            </p>
          </div>
        ))}
        <table className="w-full text-sm">
          <tbody className="divide-y divide-slate-100">
            {p.content.items.map((it, i) => (
              <tr key={i}>
                <td className="py-2">{it.description}</td>
                <td className="text-right">{it.quantity}</td>
                <td className="text-right tabular-nums">
                  {money(Math.round(it.quantity * it.unitPriceCents))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-right font-semibold">Total {money(p.totalCents)}</p>
      </Card>

      {p.contract ? (
        <Card title="Signature record" className="mt-6">
          <dl className="space-y-1 text-sm">
            <div>
              <dt className="inline font-medium">Signed by </dt>
              <dd className="inline">
                {p.contract.signerName} ({p.contract.signerEmail})
              </dd>
            </div>
            <div>
              <dt className="inline font-medium">At </dt>
              <dd className="inline">{p.contract.signedAt.toISOString()}</dd>
            </div>
            <div>
              <dt className="font-medium">Document SHA-256</dt>
              <dd className="break-all font-mono text-xs">
                {p.contract.documentHash}
              </dd>
            </div>
          </dl>
        </Card>
      ) : null}
    </>
  );
}
