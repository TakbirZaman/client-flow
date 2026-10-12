// src/app/portal/paid/page.tsx
import { Card } from "@/components/ui";

const MESSAGES: Record<string, string> = {
  rate: "Too many requests. Please wait a minute and try again.",
  link: "This link is invalid or has expired. Ask your provider for a new one.",
  unavailable:
    "Online payment is not available for this business yet. Please contact them directly.",
  checkout:
    "We could not start the payment. Please try again or contact your provider.",
};

export default async function PortalResultPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; cancelled?: string }>;
}): Promise<JSX.Element> {
  const query = await searchParams;
  const error = query.error
    ? (MESSAGES[query.error] ?? MESSAGES.checkout)
    : null;
  const cancelled = query.cancelled === "1";
  return (
    <main className="mx-auto mt-24 max-w-md px-4">
      <Card className="text-center">
        <h1 className="mb-2 text-lg font-semibold">
          {error
            ? "Payment not completed"
            : cancelled
              ? "Payment cancelled"
              : "Thank you!"}
        </h1>
        <p className="text-sm text-slate-600">
          {error ??
            (cancelled
              ? "No charge was made. Use your portal link to try again."
              : "Checkout is complete. Payment confirmation may take a moment; reopen your portal to check the invoice status.")}
        </p>
      </Card>
    </main>
  );
}
