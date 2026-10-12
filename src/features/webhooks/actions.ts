"use server";
import { revalidatePath } from "next/cache";
import { formString, runAction } from "@/lib/action";
import { requireContext } from "@/lib/session";
import { createWebhook, deleteWebhook, retryDelivery } from "./service";
import type { ActionState } from "@/types";
export async function createWebhookAction(
  _p: ActionState,
  d: FormData,
): Promise<ActionState> {
  let secret = "";
  const result = await runAction(async () => {
    secret = await createWebhook(await requireContext(), formString(d, "url"));
    revalidatePath("/settings/webhooks");
    return undefined;
  });
  return result?.ok
    ? { ...result, message: `Copy your signing secret now: ${secret}` }
    : result;
}
export async function deleteWebhookAction(_p: ActionState, d: FormData) {
  return runAction(async () => {
    await deleteWebhook(await requireContext(), formString(d, "id"));
    revalidatePath("/settings/webhooks");
    return undefined;
  });
}
export async function retryDeliveryAction(_p: ActionState, d: FormData) {
  return runAction(async () => {
    await retryDelivery(await requireContext(), formString(d, "id"));
    revalidatePath("/settings/webhooks");
    return undefined;
  });
}
