// src/features/api-keys/actions.ts
"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { formString, runAction } from "@/lib/action";
import { requireContext } from "@/lib/session";
import { createApiKey, revokeApiKey } from "@/features/api-keys/service";
import type { ActionState } from "@/types";

export async function createApiKeyAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  let raw = "";
  const state = await runAction(async () => {
    const ctx = await requireContext();
    const name = z
      .string()
      .trim()
      .min(1)
      .max(60)
      .parse(formString(formData, "name"));
    raw = await createApiKey(ctx, name);
    revalidatePath("/settings/api-keys");
    return undefined;
  });
  if (state?.ok)
    return {
      ok: true,
      message: `Copy your key now, it will not be shown again: ${raw}`,
    };
  return state;
}

export async function revokeApiKeyAction(formData: FormData): Promise<void> {
  await runAction(async () => {
    const ctx = await requireContext();
    await revokeApiKey(ctx, formString(formData, "id"));
    revalidatePath("/settings/api-keys");
    return undefined;
  });
}
