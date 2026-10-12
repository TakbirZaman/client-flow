// src/app/sign/[token]/page.tsx
import { headers } from "next/headers";
import { Card, Empty } from "@/components/ui";
import { SignForm } from "@/features/proposals/components/sign-form";
import {
  getSigningView,
  resolveSigningLink,
} from "@/features/proposals/service";
import { AppError } from "@/lib/errors";
import { formatMoney } from "@/lib/money";
import { rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export default async function SignPage({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<JSX.Element> {
  const ip =
    (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown";
  const limit = await rateLimit(`sign-view:${ip}`, 30, 60);
  const ref = limit.ok ? await resolveSigningLink((await params).token) : null;
  const view = ref
    ? await getSigningView(ref).catch((error: unknown) => {
        if (error instanceof AppError && error.code === "NOT_FOUND")
          return null;
        throw error;
      })
    : null;

  if (!view) {
    return (
      <main className="mx-auto mt-24 max-w-md px-4">
        <Card>
          <Empty>
            {limit.ok
              ? "This link is invalid or has expired. Ask the sender for a new one."
              : "Too many attempts. Try again in a minute."}
          </Empty>
        </Card>
      </main>
    );
  }

  const money = (c: number): string => formatMoney(c, view.currency);
  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-10">
      <header>
        <p className="text-sm text-slate-500">{view.workspaceName}</p>
        <h1 className="text-2xl font-semibold">{view.title}</h1>
        <p className="text-sm text-slate-500">Prepared for {view.clientName}</p>
      </header>

      <Card className="space-y-5">
        {view.content.sections.map((s, i) => (
          <div key={i}>
            <h2 className="font-semibold">{s.heading}</h2>
            <p className="whitespace-pre-wrap text-sm text-slate-700">
              {s.body}
            </p>
          </div>
        ))}
        <table className="w-full text-sm">
          <tbody className="divide-y divide-slate-100">
            {view.content.items.map((it, i) => (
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
        <p className="text-right text-lg font-semibold">
          Total {money(view.totalCents)}
        </p>
      </Card>

      {view.contract ? (
        <Card className="border-green-200 bg-green-50">
          <p className="font-medium text-green-800">
            Signed by {view.contract.signerName}
          </p>
          <p className="text-sm text-green-700">
            {view.contract.signedAt
              .toISOString()
              .replace("T", " ")
              .slice(0, 16)}{" "}
            UTC
          </p>
        </Card>
      ) : (
        <Card title="Sign this proposal">
          <SignForm token={(await params).token} />
        </Card>
      )}

      <footer className="text-center text-xs text-slate-400">
        Powered by ClientFlow
      </footer>
    </main>
  );
}
