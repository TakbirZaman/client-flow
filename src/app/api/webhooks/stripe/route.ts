// src/app/api/webhooks/stripe/route.ts
import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { z } from "zod";
import { getConfig } from "@/lib/config";
import { logger } from "@/lib/logger";
import { getStripe } from "@/lib/stripe";
import { syncAccountStatus } from "@/features/billing/service";
import { recordStripePayment } from "@/features/invoices/service";

export const runtime = "nodejs";

const metadataSchema = z.object({
  workspaceId: z.string().min(1),
  invoiceId: z.string().min(1),
});

export async function POST(req: Request): Promise<NextResponse> {
  const signature = req.headers.get("stripe-signature");
  if (!signature)
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: "Missing signature" } },
      { status: 400 },
    );

  const rawBody = await req.text(); // must be the raw body for signature verification
  let event: Stripe.Event;
  try {
    // constructEvent also rejects stale timestamps (default 5 min tolerance) => replay protection.
    event = getStripe().webhooks.constructEvent(
      rawBody,
      signature,
      getConfig().STRIPE_WEBHOOK_SECRET,
    );
  } catch {
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: "Invalid signature" } },
      { status: 400 },
    );
  }

  try {
    if (
      event.type === "checkout.session.completed" ||
      event.type === "checkout.session.async_payment_succeeded"
    ) {
      const session = event.data.object as Stripe.Checkout.Session;
      const meta = metadataSchema.safeParse(session.metadata);
      if (
        meta.success &&
        session.payment_status === "paid" &&
        typeof session.payment_intent === "string"
      ) {
        await recordStripePayment({
          ...meta.data,
          paymentIntentId: session.payment_intent,
          amountCents: session.amount_total ?? 0,
          currency: session.currency ?? "",
        });
      }
    }
    if (event.type === "account.updated") {
      const account = event.data.object as Stripe.Account;
      await syncAccountStatus(
        account.id,
        account.charges_enabled && account.payouts_enabled,
      );
    }
    return NextResponse.json({ received: true });
  } catch (error) {
    logger.error(
      { err: error, eventId: event.id, type: event.type },
      "stripe webhook handling failed",
    );
    return NextResponse.json(
      { error: { code: "INTERNAL", message: "Webhook handling failed" } },
      { status: 500 },
    ); // Stripe retries
  }
}
