// src/features/ai/actions.ts
"use server";

import { revalidatePath } from "next/cache";
import { runAction, runDraft, type Draft } from "@/lib/action";
import { requireContext } from "@/lib/session";
import {
  draftInvoiceReminder,
  draftProposal,
  draftStatusUpdate,
  sendInvoiceReminder,
  sendStatusUpdate,
  type ProposalDraft,
} from "@/features/ai/service";
import type { ActionState } from "@/types";

export async function draftProposalAction(
  raw: unknown,
): Promise<Draft<ProposalDraft>> {
  return runDraft(async () => draftProposal(await requireContext(), raw));
}

export async function draftStatusUpdateAction(
  projectId: string,
): Promise<Draft<{ text: string }>> {
  return runDraft(async () =>
    draftStatusUpdate(await requireContext(), projectId),
  );
}

export async function draftReminderAction(
  invoiceId: string,
  tone?: string,
): Promise<Draft<{ text: string }>> {
  return runDraft(async () => {
    const { text } = await draftInvoiceReminder(
      await requireContext(),
      invoiceId,
      tone,
    );
    return { text };
  });
}

export async function sendStatusUpdateAction(
  projectId: string,
  text: string,
): Promise<ActionState> {
  return runAction(async () => {
    await sendStatusUpdate(await requireContext(), projectId, text);
    revalidatePath(`/projects/${projectId}`);
    return undefined;
  });
}

export async function sendReminderAction(
  invoiceId: string,
  text: string,
): Promise<ActionState> {
  return runAction(async () => {
    await sendInvoiceReminder(await requireContext(), invoiceId, text);
    revalidatePath(`/invoices/${invoiceId}`);
    return undefined;
  });
}
