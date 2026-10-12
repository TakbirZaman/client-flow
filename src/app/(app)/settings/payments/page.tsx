// src/app/(app)/settings/payments/page.tsx
import { Badge, Button, Card, Empty, PageHeader } from "@/components/ui";
import { startOnboardingAction } from "@/features/billing/actions";
import { getConnectStatus } from "@/features/billing/service";
import { PLATFORM_FEE_BPS } from "@/lib/money";
import { requireContextOrRedirect } from "@/lib/session";

const COPY = {
  NOT_STARTED: {
    badge: "DRAFT",
    text: "Connect a Stripe account so client payments go straight to you.",
    cta: "Set up payments",
  },
  PENDING: {
    badge: "SENT",
    text: "Stripe still needs a few details before you can get paid.",
    cta: "Continue setup",
  },
  ACTIVE: {
    badge: "PAID",
    text: "You are ready to get paid. Client payments are deposited to your Stripe account.",
    cta: "Update details",
  },
} as const;

export default async function PaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}): Promise<JSX.Element> {
  const ctx = await requireContextOrRedirect();
  if (ctx.role !== "OWNER" && ctx.role !== "ADMIN")
    return <Empty>Only owners and admins can manage payments.</Empty>;
  const status = await getConnectStatus(ctx);
  const copy = COPY[status];
  return (
    <>
      <PageHeader title="Payments" />
      <Card className="max-w-xl">
        <div className="mb-3 flex items-center gap-2">
          <Badge value={status === "ACTIVE" ? "PAID" : copy.badge} />
          <span className="text-sm font-medium">
            {status.replace("_", " ")}
          </span>
        </div>
        <p className="mb-4 text-sm text-slate-600">{copy.text}</p>
        {(await searchParams).error ? (
          <p
            role="alert"
            className="mb-3 rounded-md bg-red-50 p-2 text-sm text-red-700"
          >
            We could not reach Stripe. Please try again.
          </p>
        ) : null}
        <form action={startOnboardingAction}>
          <Button type="submit">{copy.cta}</Button>
        </form>
        <p className="mt-4 text-xs text-slate-500">
          ClientFlow adds a {PLATFORM_FEE_BPS / 100}% platform fee on top of
          Stripe&apos;s processing fees.
        </p>
      </Card>
    </>
  );
}
