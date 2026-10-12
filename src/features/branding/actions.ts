"use server";
import { revalidatePath } from "next/cache";
import { formString, runAction } from "@/lib/action";
import { requireContext } from "@/lib/session";
import { saveBranding, addDomain, verifyDomain, removeDomain } from "./service";
import type { ActionState } from "@/types";
export async function brandingAction(_p: ActionState, d: FormData) {
  return runAction(async () => {
    await saveBranding(await requireContext(), Object.fromEntries(d));
    revalidatePath("/settings/portal");
    return undefined;
  });
}
export async function domainAction(_p: ActionState, d: FormData) {
  return runAction(async () => {
    await addDomain(await requireContext(), formString(d, "hostname"));
    revalidatePath("/settings/portal");
    return undefined;
  });
}
export async function verifyDomainAction(_p: ActionState, d: FormData) {
  return runAction(async () => {
    await verifyDomain(await requireContext(), formString(d, "id"));
    revalidatePath("/settings/portal");
    return undefined;
  });
}
export async function removeDomainAction(_p: ActionState, d: FormData) {
  return runAction(async () => {
    await removeDomain(await requireContext(), formString(d, "id"));
    revalidatePath("/settings/portal");
    return undefined;
  });
}
