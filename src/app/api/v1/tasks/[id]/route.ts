import { NextResponse } from "next/server";
import { z } from "zod";
import { apiRoute, readJson } from "@/lib/api";
import { setTaskStatus } from "@/features/projects/service";
export const PATCH = apiRoute<{ id: string }>(async (req, ctx, { id }) => {
  const { status } = z
    .object({ status: z.enum(["TODO", "IN_PROGRESS", "DONE"]) })
    .parse(await readJson(req));
  await setTaskStatus(ctx, { taskId: id, status });
  return NextResponse.json({ ok: true });
});
