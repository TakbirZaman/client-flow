// src/app/api/v1/invoices/[id]/send/route.ts
import { NextResponse } from "next/server";
import { apiRoute } from "@/lib/api";
import { sendInvoice } from "@/features/invoices/service";

export const POST = apiRoute<{ id: string }>(async (_req, ctx, params) => {
  await sendInvoice(ctx, params.id);
  return NextResponse.json({ ok: true });
});
