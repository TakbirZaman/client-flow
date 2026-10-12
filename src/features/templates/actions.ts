"use server";
import { revalidatePath } from "next/cache";
import { formString, runAction } from "@/lib/action";
import { requireContext } from "@/lib/session";
import {
  saveTemplate,
  publishTemplate,
  installTemplate,
  unpublishTemplate,
  useTemplate,
} from "./service";
import type { ActionState } from "@/types";
export async function templateAction(_p: ActionState, d: FormData) {
  return runAction(async () => {
    const ctx = await requireContext();
    const id = formString(d, "id");
    switch (formString(d, "op")) {
      case "save":
        await saveTemplate(ctx, Object.fromEntries(d));
        break;
      case "publish":
        await publishTemplate(ctx, id, formString(d, "confirmation"));
        break;
      case "install":
        await installTemplate(ctx, id);
        break;
      case "unpublish":
        await unpublishTemplate(ctx, id);
        break;
      case "use": {
        const p = await useTemplate(ctx, id, formString(d, "clientId"));
        revalidatePath("/proposals");
        return p.id;
      }
      default:
        throw new Error("Unknown operation");
    }
    revalidatePath("/templates");
    return undefined;
  });
}
