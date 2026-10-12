// src/features/time/schemas.ts
import { z } from "zod";

export const logTimeSchema = z.object({
  taskId: z.string().min(1),
  startedAt: z.coerce.date(),
  durationSec: z
    .number()
    .int()
    .min(1)
    .max(60 * 60 * 24),
  billable: z.boolean().default(true),
  rateCents: z.number().int().min(0).max(10_000_000).optional(),
});
export type LogTimeInput = z.infer<typeof logTimeSchema>;
