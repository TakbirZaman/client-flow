// src/features/projects/schemas.ts
import { z } from "zod";

export const createProjectSchema = z.object({
  clientId: z.string().min(1),
  name: z.string().trim().min(1).max(120),
  budgetCents: z.number().int().min(0).max(1_000_000_000).optional(),
  dueDate: z.coerce.date().optional(),
});
export type CreateProjectInput = z.infer<typeof createProjectSchema>;

export const createTaskSchema = z.object({
  projectId: z.string().min(1),
  title: z.string().trim().min(1).max(200),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).default("MEDIUM"),
});
export type CreateTaskInput = z.infer<typeof createTaskSchema>;

export const setTaskStatusSchema = z.object({
  taskId: z.string().min(1),
  status: z.enum(["TODO", "IN_PROGRESS", "DONE"]),
});
export type SetTaskStatusInput = z.infer<typeof setTaskStatusSchema>;
