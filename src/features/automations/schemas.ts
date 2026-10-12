// src/features/automations/schemas.ts
import { z } from "zod";

export const triggerSchema = z.enum([
  "INVOICE_OVERDUE",
  "INVOICE_PAID",
  "PROPOSAL_ACCEPTED",
]);
export type Trigger = z.infer<typeof triggerSchema>;

export const conditionSchema = z.object({
  field: z.literal("totalCents"),
  op: z.enum(["gt", "gte", "lt", "lte", "eq"]),
  value: z.number().int().min(0).max(1_000_000_000_000),
});
export type Condition = z.infer<typeof conditionSchema>;

// Recipients are restricted to the client or the team. Arbitrary addresses would turn
// automations into a spam relay.
export const actionSchema = z.object({
  type: z.literal("SEND_EMAIL"),
  to: z.enum(["CLIENT", "TEAM"]),
  subject: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(3000),
});
export type Action = z.infer<typeof actionSchema>;

export const createAutomationSchema = z.object({
  name: z.string().trim().min(1).max(100),
  trigger: triggerSchema,
  conditions: z.array(conditionSchema).max(5).default([]),
  actions: z.array(actionSchema).min(1).max(5),
});
export type CreateAutomationInput = z.infer<typeof createAutomationSchema>;

export const TRIGGER_LABELS: Record<Trigger, string> = {
  INVOICE_OVERDUE: "An invoice becomes overdue",
  INVOICE_PAID: "An invoice is paid",
  PROPOSAL_ACCEPTED: "A proposal is signed",
};

export const TRIGGER_VARIABLES: Record<Trigger, string[]> = {
  INVOICE_OVERDUE: [
    "client_name",
    "workspace_name",
    "invoice_number",
    "invoice_total",
    "invoice_due_date",
  ],
  INVOICE_PAID: [
    "client_name",
    "workspace_name",
    "invoice_number",
    "invoice_total",
  ],
  PROPOSAL_ACCEPTED: [
    "client_name",
    "workspace_name",
    "proposal_title",
    "proposal_total",
  ],
};
