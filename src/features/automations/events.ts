// src/features/automations/events.ts
import { formatMoney } from "@/lib/money";
import type { AutomationEvent } from "@/lib/queue";

interface Common {
  workspaceId: string;
  workspaceName: string;
  clientName: string;
  clientEmail: string;
  currency: string;
  totalCents: number;
}

export function invoiceEvent(
  trigger: "INVOICE_OVERDUE" | "INVOICE_PAID",
  c: Common & { invoiceId: string; number: string; dueDate: Date },
): AutomationEvent {
  return {
    workspaceId: c.workspaceId,
    trigger,
    entityType: "Invoice",
    entityId: c.invoiceId,
    clientEmail: c.clientEmail,
    payload: {
      totalCents: c.totalCents,
      client_name: c.clientName,
      workspace_name: c.workspaceName,
      invoice_number: c.number,
      invoice_total: formatMoney(c.totalCents, c.currency),
      invoice_due_date: c.dueDate.toISOString().slice(0, 10),
    },
  };
}

export function proposalAcceptedEvent(
  c: Common & { proposalId: string; title: string },
): AutomationEvent {
  return {
    workspaceId: c.workspaceId,
    trigger: "PROPOSAL_ACCEPTED",
    entityType: "Proposal",
    entityId: c.proposalId,
    clientEmail: c.clientEmail,
    payload: {
      totalCents: c.totalCents,
      client_name: c.clientName,
      workspace_name: c.workspaceName,
      proposal_title: c.title,
      proposal_total: formatMoney(c.totalCents, c.currency),
    },
  };
}
