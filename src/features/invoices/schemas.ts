// src/features/invoices/schemas.ts
import { z } from "zod";

export const invoiceItemSchema = z.object({
  description: z.string().trim().min(1).max(300),
  quantity: z.number().positive().max(100_000),
  unitPriceCents: z.number().int().min(0).max(1_000_000_000),
  taxRateBps: z.number().int().min(0).max(10_000).default(0),
});

export const createInvoiceSchema = z.object({
  clientId: z.string().min(1),
  dueDate: z.coerce.date(),
  notes: z.string().trim().max(2000).optional(),
  items: z.array(invoiceItemSchema).min(1).max(100),
});
export type CreateInvoiceInput = z.infer<typeof createInvoiceSchema>;

export const invoiceListQuerySchema = z.object({
  status: z
    .enum(["DRAFT", "SENT", "VIEWED", "PAID", "OVERDUE", "VOID"])
    .optional(),
});
