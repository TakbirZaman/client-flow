// src/app/api/v1/projects/route.ts
import { NextResponse } from "next/server";
import { apiRoute, readJson } from "@/lib/api";
import { pageQuerySchema } from "@/lib/pagination";
import { createProjectSchema } from "@/features/projects/schemas";
import { createProject, listProjects } from "@/features/projects/service";

export const GET = apiRoute(async (req, ctx) => {
  const query = pageQuerySchema.parse(
    Object.fromEntries(req.nextUrl.searchParams),
  );
  return NextResponse.json(await listProjects(ctx, query));
});

export const POST = apiRoute(async (req, ctx) => {
  const input = createProjectSchema.parse(await readJson(req));
  return NextResponse.json(await createProject(ctx, input), { status: 201 });
});
