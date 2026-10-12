// src/app/(app)/proposals/page.tsx
import Link from "next/link";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";
import { listProposals } from "@/features/proposals/service";
import { formatMoney } from "@/lib/money";
import { can } from "@/lib/permissions";
import { requireContextOrRedirect } from "@/lib/session";

export default async function ProposalsPage(): Promise<JSX.Element> {
  const ctx = await requireContextOrRedirect();
  const { items } = await listProposals(ctx, { limit: 50 });
  return (
    <>
      <PageHeader title="Proposals">
        {can(ctx.role, "proposal:write") ? (
          <Link
            href="/proposals/new"
            className="rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700"
          >
            New proposal
          </Link>
        ) : null}
      </PageHeader>
      <Card>
        {items.length === 0 ? (
          <Empty>No proposals yet.</Empty>
        ) : (
          <ul className="divide-y divide-slate-100">
            {items.map((p) => (
              <li
                key={p.id}
                className="flex items-center justify-between py-3 text-sm"
              >
                <div>
                  <Link
                    href={`/proposals/${p.id}`}
                    className="font-medium text-brand-600 hover:underline"
                  >
                    {p.title}
                  </Link>
                  <p className="text-slate-500">{p.clientName}</p>
                </div>
                <div className="flex items-center gap-3">
                  <Badge value={p.status} />
                  <span className="tabular-nums">
                    {formatMoney(p.totalCents, p.currency)}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
