"use server";
import { revalidatePath } from "next/cache";
import { formString, runAction } from "@/lib/action";
import { requireContext } from "@/lib/session";
import { upload, removeFile } from "./service";
import type { ActionState } from "@/types";
export async function uploadAction(_p: ActionState, d: FormData) {
  return runAction(async () => {
    const file = d.get("file");
    if (!file || typeof file === "string") throw new Error("Select a file");
    await upload(await requireContext(), formString(d, "projectId"), file);
    revalidatePath("/files");
    return undefined;
  });
}
export async function deleteFileAction(_p: ActionState, d: FormData) {
  return runAction(async () => {
    await removeFile(await requireContext(), formString(d, "id"));
    revalidatePath("/files");
    return undefined;
  });
}
