// src/features/projects/actions.ts
"use server";

import { revalidatePath } from "next/cache";
import { formString, runAction } from "@/lib/action";
import { requireContext } from "@/lib/session";
import {
  createProjectSchema,
  createTaskSchema,
  setTaskStatusSchema,
} from "@/features/projects/schemas";
import {
  createProject,
  createTask,
  setTaskStatus,
} from "@/features/projects/service";
import type { ActionState } from "@/types";

export async function createProjectAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    const ctx = await requireContext();
    const budget = formString(formData, "budget");
    const due = formString(formData, "dueDate");
    const input = createProjectSchema.parse({
      clientId: formString(formData, "clientId"),
      name: formString(formData, "name"),
      budgetCents: budget ? Math.round(Number(budget) * 100) : undefined,
      dueDate: due || undefined,
    });
    const { id } = await createProject(ctx, input);
    revalidatePath("/projects");
    return id;
  });
}

export async function createTaskAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    const ctx = await requireContext();
    const input = createTaskSchema.parse({
      projectId: formString(formData, "projectId"),
      title: formString(formData, "title"),
      priority: formString(formData, "priority") || undefined,
    });
    const { id } = await createTask(ctx, input);
    revalidatePath(`/projects/${input.projectId}`);
    return id;
  });
}

export async function setTaskStatusAction(formData: FormData): Promise<void> {
  await runAction(async () => {
    const ctx = await requireContext();
    const input = setTaskStatusSchema.parse({
      taskId: formString(formData, "taskId"),
      status: formString(formData, "status"),
    });
    await setTaskStatus(ctx, input);
    revalidatePath(`/projects/${formString(formData, "projectId")}`);
    return undefined;
  });
}
