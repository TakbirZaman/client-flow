// src/features/clients/schemas.ts
import { z } from "zod";

export const createClientSchema = z.object({
  name: z.string().trim().min(1).max(120),
  billingEmail: z.string().trim().toLowerCase().email(),
  currency: z.string().trim().toUpperCase().length(3).default("USD"),
  taxId: z
    .string()
    .trim()
    .max(50)
    .optional()
    .or(z.literal("").transform(() => undefined)),
});
export type CreateClientInput = z.infer<typeof createClientSchema>;
