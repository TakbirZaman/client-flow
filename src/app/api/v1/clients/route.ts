// src/app/api/v1/clients/route.ts
import { NextResponse } from "next/server";
import { apiRoute, readJson } from "@/lib/api";
import { pageQuerySchema } from "@/lib/pagination";
import { createClientSchema } from "@/features/clients/schemas";
import { createClient, listClients } from "@/features/clients/service";

export const GET = apiRoute(async (req, ctx) => {
  const query = pageQuerySchema.parse(
    Object.fromEntries(req.nextUrl.searchParams),
  );
  return NextResponse.json(await listClients(ctx, query));
});

export const POST = apiRoute(async (req, ctx) => {
  const input = createClientSchema.parse(await readJson(req));
  return NextResponse.json(await createClient(ctx, input), { status: 201 });
});
