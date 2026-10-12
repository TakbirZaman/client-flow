// src/features/proposals/schemas.ts
import { z } from "zod";
import { invoiceItemSchema } from "@/features/invoices/schemas";

export const sectionSchema = z.object({
  heading: z.string().trim().min(1).max(120),
  body: z.string().trim().min(1).max(5000),
});

export const proposalContentSchema = z.object({
  sections: z.array(sectionSchema).min(1).max(20),
  items: z.array(invoiceItemSchema).min(1).max(100),
});
export type ProposalContent = z.infer<typeof proposalContentSchema>;

export const createProposalSchema = z.object({
  clientId: z.string().min(1),
  title: z.string().trim().min(1).max(160),
  sections: proposalContentSchema.shape.sections,
  items: proposalContentSchema.shape.items,
});
export type CreateProposalInput = z.infer<typeof createProposalSchema>;

export const signSchema = z.object({
  signerName: z.string().trim().min(2).max(120),
  signerEmail: z.string().trim().toLowerCase().email(),
  consent: z.literal(true, {
    errorMap: () => ({ message: "You must agree to sign electronically" }),
  }),
});
export type SignInput = z.infer<typeof signSchema>;
