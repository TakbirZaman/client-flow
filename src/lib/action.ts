// src/lib/action.ts
import { ZodError } from "zod";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import type { ActionState } from "@/types";

/** Wraps a server-action body. Returns the created entity id (if any) on success. */
export async function runAction(
  fn: () => Promise<string | undefined>,
): Promise<ActionState> {
  try {
    const id = await fn();
    return { ok: true, id };
  } catch (error) {
    if (error instanceof ZodError) {
      return {
        ok: false,
        message: "Please fix the highlighted fields",
        fieldErrors: error.flatten().fieldErrors,
      };
    }
    if (error instanceof AppError) return { ok: false, message: error.message };
    logger.error({ err: error }, "server action failed");
    return { ok: false, message: "Something went wrong. Please try again." };
  }
}

export function formString(data: FormData, key: string): string {
  const value = data.get(key);
  return typeof value === "string" ? value : "";
}

export type Draft<T> = ({ ok: true } & T) | { ok: false; message: string };

/** Like runAction, but returns data (AI drafts) on success. */
export async function runDraft<T extends object>(
  fn: () => Promise<T>,
): Promise<Draft<T>> {
  try {
    return { ok: true, ...(await fn()) };
  } catch (error) {
    if (error instanceof ZodError)
      return { ok: false, message: "Please check your input and try again." };
    if (error instanceof AppError) return { ok: false, message: error.message };
    logger.error({ err: error }, "draft action failed");
    return { ok: false, message: "Something went wrong. Please try again." };
  }
}
