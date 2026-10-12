// src/features/proposals/actions.ts
"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { formString, runAction } from "@/lib/action";
import { requireContext } from "@/lib/session";
import { rateLimit } from "@/lib/rate-limit";
import { createProposalSchema, signSchema } from "@/features/proposals/schemas";
import {
  createInvoiceFromProposal,
  createProposal,
  resolveSigningLink,
  sendProposal,
  signProposal,
} from "@/features/proposals/service";
import type { ActionState } from "@/types";

export async function createProposalAction(raw: unknown): Promise<ActionState> {
  return runAction(async () => {
    const ctx = await requireContext();
    const { id } = await createProposal(ctx, createProposalSchema.parse(raw));
    revalidatePath("/proposals");
    return id;
  });
}

export async function sendProposalAction(formData: FormData): Promise<void> {
  await runAction(async () => {
    const ctx = await requireContext();
    const id = formString(formData, "id");
    await sendProposal(ctx, id);
    revalidatePath(`/proposals/${id}`);
    revalidatePath("/proposals");
    return undefined;
  });
}

export async function invoiceFromProposalAction(
  formData: FormData,
): Promise<void> {
  let invoiceId: string | undefined;
  await runAction(async () => {
    const ctx = await requireContext();
    invoiceId = (
      await createInvoiceFromProposal(ctx, formString(formData, "id"))
    ).id;
    return undefined;
  });
  if (invoiceId) redirect(`/invoices/${invoiceId}`);
}

/** Public: authorised only by the unguessable signing link. Rate limited per IP. */
export async function signProposalAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const userAgent = h.get("user-agent") ?? "unknown";
  const token = formString(formData, "token");

  const state = await runAction(async () => {
    const limit = await rateLimit(`sign:${ip}`, 10, 60);
    if (!limit.ok) throw new Error("rate limited");
    const ref = await resolveSigningLink(token);
    if (!ref) throw new Error("invalid link");
    const input = signSchema.parse({
      signerName: formString(formData, "signerName"),
      signerEmail: formString(formData, "signerEmail"),
      consent: formData.get("consent") === "on",
    });
    await signProposal(ref, input, { ip, userAgent });
    return undefined;
  });
  revalidatePath(`/sign/${token}`);
  return state;
}
