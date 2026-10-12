// src/app/api/v1/invoices/route.ts
import { NextResponse } from "next/server";
import { apiRoute, readJson } from "@/lib/api";
import { validation } from "@/lib/errors";
import { pageQuerySchema } from "@/lib/pagination";
import {
  createInvoiceSchema,
  invoiceListQuerySchema,
} from "@/features/invoices/schemas";
import { createInvoice, listInvoices } from "@/features/invoices/service";

export const GET = apiRoute(async (req, ctx) => {
  const params = Object.fromEntries(req.nextUrl.searchParams);
  const query = pageQuerySchema.parse(params);
  const { status } = invoiceListQuerySchema.parse(params);
  return NextResponse.json(await listInvoices(ctx, query, status));
});

export const POST = apiRoute(async (req, ctx) => {
  // Money-creating POSTs require an idempotency key.
  const key = req.headers.get("idempotency-key")?.trim();
  if (!key || key.length > 128)
    throw validation({
      header: ["Idempotency-Key header is required (max 128 chars)"],
    });
  const input = createInvoiceSchema.parse(await readJson(req));
  return NextResponse.json(await createInvoice(ctx, input, key), {
    status: 201,
  });
});
