"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { formString, runAction } from "@/lib/action";
import { requireContext } from "@/lib/session";
import { disconnect, slackMessage, selectXeroTenant, startOAuth } from "./service";
import { providerSchema } from "./providers";
import type { ActionState } from "@/types";
export async function disconnectAction(_p: ActionState, d: FormData) {
  return runAction(async () => {
    await disconnect(
      await requireContext(),
      providerSchema.parse(formString(d, "provider")),
    );
    revalidatePath("/settings/integrations");
    return undefined;
  });
}
export async function slackAction(_p: ActionState, d: FormData) {
  return runAction(async () => {
    await slackMessage(await requireContext(), Object.fromEntries(d));
    return undefined;
  });
}
export async function xeroAction(_p: ActionState, d: FormData) {
  return runAction(async () => {
    await selectXeroTenant(await requireContext(), formString(d, "tenantId"));
    revalidatePath("/settings/integrations");
    return undefined;
  });
}

export async function connectIntegrationAction(formData: FormData): Promise<void> {
  const ctx = await requireContext();
  const provider = providerSchema.parse(formString(formData, "provider"));
  const authorizationUrl = await startOAuth(ctx, provider);
  redirect(authorizationUrl);
}
