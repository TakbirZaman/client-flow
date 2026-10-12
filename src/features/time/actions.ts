// src/features/time/actions.ts
"use server";

import { revalidatePath } from "next/cache";
import { runAction } from "@/lib/action";
import { requireContext } from "@/lib/session";
import { logTimeSchema } from "@/features/time/schemas";
import { logTime } from "@/features/time/service";
import type { ActionState } from "@/types";

/** Called by the timer widget (client) with a plain object. */
export async function logTimeAction(raw: unknown): Promise<ActionState> {
  return runAction(async () => {
    const ctx = await requireContext();
    const { id } = await logTime(ctx, logTimeSchema.parse(raw));
    revalidatePath("/projects", "layout");
    revalidatePath("/dashboard");
    return id;
  });
}
