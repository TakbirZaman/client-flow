// src/features/invoices/actions.ts
"use server";

import { revalidatePath } from "next/cache";
import { randomUUID } from "node:crypto";
import { formString, runAction } from "@/lib/action";
import { requireContext } from "@/lib/session";
import { createInvoiceSchema } from "@/features/invoices/schemas";
import {
  createInvoice,
  sendInvoice,
  voidInvoice,
} from "@/features/invoices/service";
import type { ActionState } from "@/types";

/** idempotencyKey is generated once per form mount on the client, so double-submits create one invoice. */
export async function createInvoiceAction(
  raw: unknown,
  idempotencyKey?: string,
): Promise<ActionState> {
  return runAction(async () => {
    const ctx = await requireContext();
    const input = createInvoiceSchema.parse(raw);
    const created = await createInvoice(
      ctx,
      input,
      idempotencyKey ?? randomUUID(),
    );
    revalidatePath("/invoices");
    revalidatePath("/dashboard");
    return created.id;
  });
}

export async function sendInvoiceAction(formData: FormData): Promise<void> {
  await runAction(async () => {
    const ctx = await requireContext();
    const id = formString(formData, "id");
    await sendInvoice(ctx, id);
    revalidatePath(`/invoices/${id}`);
    revalidatePath("/invoices");
    return undefined;
  });
}

export async function voidInvoiceAction(formData: FormData): Promise<void> {
  await runAction(async () => {
    const ctx = await requireContext();
    const id = formString(formData, "id");
    await voidInvoice(ctx, id);
    revalidatePath(`/invoices/${id}`);
    revalidatePath("/invoices");
    return undefined;
  });
}
