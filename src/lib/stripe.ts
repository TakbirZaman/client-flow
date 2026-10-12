// src/lib/stripe.ts
import Stripe from "stripe";
import { getConfig } from "@/lib/config";

let client: Stripe | undefined;

export function getStripe(): Stripe {
  client ??= new Stripe(getConfig().STRIPE_SECRET_KEY);
  return client;
}
