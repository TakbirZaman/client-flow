// src/features/automations/actions.ts
"use server";

import { revalidatePath } from "next/cache";
import { formString, runAction } from "@/lib/action";
import { requireContext } from "@/lib/session";
import { createAutomationSchema } from "@/features/automations/schemas";
import {
  createAutomation,
  deleteAutomation,
  setAutomationEnabled,
} from "@/features/automations/service";
import type { ActionState } from "@/types";

export async function createAutomationAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    const ctx = await requireContext();
    const minAmount = formString(formData, "minAmount");
    const input = createAutomationSchema.parse({
      name: formString(formData, "name"),
      trigger: formString(formData, "trigger"),
      conditions: minAmount
        ? [
            {
              field: "totalCents",
              op: "gte",
              value: Math.round(Number(minAmount) * 100),
            },
          ]
        : [],
      actions: [
        {
          type: "SEND_EMAIL",
          to: formString(formData, "to"),
          subject: formString(formData, "subject"),
          body: formString(formData, "body"),
        },
      ],
    });
    const { id } = await createAutomation(ctx, input);
    revalidatePath("/automations");
    return id;
  });
}

export async function toggleAutomationAction(
  formData: FormData,
): Promise<void> {
  await runAction(async () => {
    const ctx = await requireContext();
    await setAutomationEnabled(
      ctx,
      formString(formData, "id"),
      formString(formData, "enabled") === "true",
    );
    revalidatePath("/automations");
    return undefined;
  });
}

export async function deleteAutomationAction(
  formData: FormData,
): Promise<void> {
  await runAction(async () => {
    const ctx = await requireContext();
    await deleteAutomation(ctx, formString(formData, "id"));
    revalidatePath("/automations");
    return undefined;
  });
}
