// src/app/(app)/dashboard/page.tsx
import Link from "next/link";
import { Card, PageHeader } from "@/components/ui";
import { getRisks } from "@/features/dashboard/risks";
import { getDashboardStats } from "@/features/dashboard/service";
import { formatMoney } from "@/lib/money";
import { requireContextOrRedirect } from "@/lib/session";

function Stat({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}): JSX.Element {
  return (
    <Card>
      <p className="text-xs uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
      {hint ? <p className="mt-1 text-xs text-slate-500">{hint}</p> : null}
    </Card>
  );
}

export default async function DashboardPage(): Promise<JSX.Element> {
  const ctx = await requireContextOrRedirect();
  const [stats, risks] = await Promise.all([
    getDashboardStats(ctx),
    getRisks(ctx),
  ]);
  return (
    <>
      <PageHeader title="Dashboard" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.canSeeFinance ? (
          <>
            <Stat
              label="Outstanding"
              value={
                stats.outstanding
                  .map((r) => formatMoney(r.cents, r.currency))
                  .join(" / ") || "—"
              }
              hint={`${stats.overdueCount} overdue`}
            />
            <Stat
              label="Paid, last 30 days"
              value={
                stats.paid
                  .map((r) => formatMoney(r.cents, r.currency))
                  .join(" / ") || "—"
              }
            />
          </>
        ) : null}
        <Stat label="Active projects" value={String(stats.activeProjects)} />
        <Stat label="Hours this week" value={String(stats.hoursThisWeek)} />
      </div>
      <Card title="Needs attention" className="mt-6">
        {risks.length === 0 ? (
          <p className="text-sm text-slate-500">
            Nothing at risk right now. 🎉
          </p>
        ) : (
          <ul className="space-y-2 text-sm">
            {risks.map((r, i) => (
              <li key={i} className="flex items-start gap-2">
                <span
                  className={
                    r.severity === "high" ? "text-red-600" : "text-amber-600"
                  }
                >
                  ●
                </span>
                <Link href={r.href} className="hover:underline">
                  {r.label}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
