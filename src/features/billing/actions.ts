// src/features/billing/actions.ts
"use server";

import { redirect } from "next/navigation";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { requireContext } from "@/lib/session";
import { createOnboardingLink } from "@/features/billing/service";

export async function startOnboardingAction(): Promise<void> {
  let url: string;
  try {
    url = await createOnboardingLink(await requireContext());
  } catch (error) {
    if (!(error instanceof AppError))
      logger.error({ err: error }, "stripe onboarding failed");
    redirect("/settings/payments?error=1");
  }
  redirect(url);
}
