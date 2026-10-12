// src/features/portal/actions.ts
"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { formString } from "@/lib/action";
import { rateLimit } from "@/lib/rate-limit";
import { logger } from "@/lib/logger";
import { AppError } from "@/lib/errors";
import {
  createPortalCheckout,
  resolvePortalLink,
} from "@/features/portal/service";

export async function payInvoiceAction(formData: FormData): Promise<void> {
  const ip =
    (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown";
  const limit = await rateLimit(`portal-pay:${ip}`, 20, 60);
  if (!limit.ok) redirect("/portal/paid?error=rate");

  const link = await resolvePortalLink(formString(formData, "token"));
  if (!link) redirect("/portal/paid?error=link");

  let url: string;
  try {
    url = await createPortalCheckout(link, formString(formData, "invoiceId"));
  } catch (error) {
    if (error instanceof AppError && error.code === "CONFLICT")
      redirect("/portal/paid?error=unavailable");
    if (!(error instanceof AppError))
      logger.error({ err: error }, "portal checkout failed");
    redirect("/portal/paid?error=checkout");
  }
  redirect(url);
}
