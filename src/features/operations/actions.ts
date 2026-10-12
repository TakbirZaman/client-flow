"use server";
import { revalidatePath } from "next/cache";
import { runAction } from "@/lib/action";
import { requireContext } from "@/lib/session";
import { setCapacity, allocate, transferOwnership } from "./service";
import type { ActionState } from "@/types";
export async function capacityAction(_prev: ActionState, data: FormData) {
  return runAction(async () => {
    await setCapacity(await requireContext(), Object.fromEntries(data));
    revalidatePath("/analytics");
    return undefined;
  });
}
export async function allocateAction(_prev: ActionState, data: FormData) {
  return runAction(async () => {
    await allocate(await requireContext(), Object.fromEntries(data));
    revalidatePath("/analytics");
    return undefined;
  });
}
export async function transferAction(_prev: ActionState, data: FormData) {
  return runAction(async () => {
    await transferOwnership(await requireContext(), Object.fromEntries(data));
    revalidatePath("/");
    return undefined;
  });
}
