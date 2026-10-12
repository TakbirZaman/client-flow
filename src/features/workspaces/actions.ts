// src/features/workspaces/actions.ts
"use server";

import { revalidatePath } from "next/cache";
import { formString, runAction } from "@/lib/action";
import { requireContext } from "@/lib/session";
import { rateSchema, setDefaultRate } from "@/features/workspaces/service";
import type { ActionState } from "@/types";

export async function setDefaultRateAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    const ctx = await requireContext();
    const raw = formString(formData, "rate");
    const input = rateSchema.parse({
      defaultRateCents: raw ? Math.round(Number(raw) * 100) : null,
    });
    await setDefaultRate(ctx, input);
    revalidatePath("/settings/workspace");
    return undefined;
  });
}
