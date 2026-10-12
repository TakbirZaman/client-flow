import { NextResponse } from "next/server";
import { apiRoute, readJson } from "@/lib/api";
import { logTimeSchema } from "@/features/time/schemas";
import { logTime } from "@/features/time/service";
export const POST = apiRoute(async (req, ctx) =>
  NextResponse.json(
    await logTime(ctx, logTimeSchema.parse(await readJson(req))),
    { status: 201 },
  ),
);
