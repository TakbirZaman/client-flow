// src/features/clients/actions.ts
"use server";

import { revalidatePath } from "next/cache";
import { formString, runAction } from "@/lib/action";
import { requireContext } from "@/lib/session";
import { createClientSchema } from "@/features/clients/schemas";
import { archiveClient, createClient } from "@/features/clients/service";
import type { ActionState } from "@/types";

export async function createClientAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    const ctx = await requireContext();
    const input = createClientSchema.parse({
      name: formString(formData, "name"),
      billingEmail: formString(formData, "billingEmail"),
      currency: formString(formData, "currency") || undefined,
      taxId: formString(formData, "taxId"),
    });
    const { id } = await createClient(ctx, input);
    revalidatePath("/clients");
    return id;
  });
}

export async function archiveClientAction(formData: FormData): Promise<void> {
  await runAction(async () => {
    const ctx = await requireContext();
    await archiveClient(ctx, formString(formData, "id"));
    revalidatePath("/clients");
    return undefined;
  });
}
