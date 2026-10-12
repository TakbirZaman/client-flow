// src/app/api/v1/projects/[id]/tasks/route.ts
import { NextResponse } from "next/server";
import { z } from "zod";
import { apiRoute, readJson } from "@/lib/api";
import { createTaskSchema } from "@/features/projects/schemas";
import { createTask, getProject } from "@/features/projects/service";

export const GET = apiRoute<{ id: string }>(async (_req, ctx, params) => {
  const project = await getProject(ctx, z.string().min(1).parse(params.id));
  return NextResponse.json({ items: project.tasks });
});

export const POST = apiRoute<{ id: string }>(async (req, ctx, params) => {
  const body = z
    .object({
      title: createTaskSchema.shape.title,
      priority: createTaskSchema.shape.priority,
    })
    .parse(await readJson(req));
  const input = createTaskSchema.parse({ ...body, projectId: params.id });
  return NextResponse.json(await createTask(ctx, input), { status: 201 });
});
