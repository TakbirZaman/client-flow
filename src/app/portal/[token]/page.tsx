// src/app/portal/[token]/page.tsx
import {
  portalBranding,
  validatePortalHost,
} from "@/features/branding/service";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { Badge, Button, Card, Empty } from "@/components/ui";
import { payInvoiceAction } from "@/features/portal/actions";
import { getPortalData, resolvePortalLink } from "@/features/portal/service";
import { formatMoney } from "@/lib/money";
import { rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export default async function PortalPage({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<JSX.Element> {
  const { token } = await params;
  // Brute-force protection on magic links.
  const ip =
    (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown";
  const limit = await rateLimit(`portal:${ip}`, 30, 60);
  const link = limit.ok ? await resolvePortalLink(token) : null;

  if (!link) {
    return (
      <main className="mx-auto mt-24 max-w-md px-4">
        <Card>
          <Empty>
            {limit.ok
              ? "This link is invalid or has expired. Ask your provider for a new one."
              : "Too many attempts. Try again in a minute."}
          </Empty>
        </Card>
      </main>
    );
  }

  if (
    !(await validatePortalHost(
      link.workspaceId,
      (await headers()).get("host") ?? "",
    ))
  )
    notFound();
  const branding = await portalBranding(link.workspaceId);
  const data = await getPortalData(link);
  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-10">
      <header
        style={{
          borderTop: `4px solid ${branding?.color ?? "#4f46e5"}`,
          paddingTop: 16,
        }}
      >
        {branding?.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={branding.logoUrl}
            alt={branding.name}
            className="mb-3 h-12 max-w-48 object-contain"
            referrerPolicy="no-referrer"
          />
        ) : null}
        <p className="text-sm text-slate-500">
          {branding?.name ?? data.workspaceName}
        </p>
        <h1 className="text-2xl font-semibold">Hello, {data.clientName}</h1>
      </header>

      <Card title="Projects">
        {data.projects.length === 0 ? (
          <Empty>No projects yet.</Empty>
        ) : (
          <ul className="space-y-3">
            {data.projects.map((p) => (
              <li key={p.id} className="text-sm">
                <div className="mb-1 flex items-center justify-between">
                  <span className="font-medium">{p.name}</span>
                  <span className="text-slate-500">
                    {p.done}/{p.total} tasks done
                  </span>
                </div>
                <progress
                  className="h-2 w-full"
                  max={Math.max(p.total, 1)}
                  value={p.done}
                />
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Invoices">
        {data.invoices.length === 0 ? (
          <Empty>No invoices yet.</Empty>
        ) : (
          <ul className="divide-y divide-slate-100">
            {data.invoices.map((i) => (
              <li
                key={i.id}
                className="flex items-center justify-between py-3 text-sm"
              >
                <div>
                  <p className="font-medium">{i.number}</p>
                  <p className="text-slate-500">
                    Due {i.dueDate.toISOString().slice(0, 10)}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <Badge value={i.status} />
                  <span className="tabular-nums">
                    {formatMoney(i.totalCents, i.currency)}
                  </span>
                  {i.status !== "PAID" ? (
                    <form action={payInvoiceAction}>
                      <input type="hidden" name="token" value={token} />
                      <input type="hidden" name="invoiceId" value={i.id} />
                      <Button type="submit">Pay now</Button>
                    </form>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {!branding && (
        <footer className="text-center text-xs text-slate-400">
          <a href="https://clientflow.example" className="hover:text-slate-600">
            Powered by ClientFlow
          </a>
        </footer>
      )}
    </main>
  );
}
