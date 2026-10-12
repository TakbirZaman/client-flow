// src/features/clients/service.ts
import { withTenant } from "@/lib/db";
import { assertCan } from "@/lib/permissions";
import { audit } from "@/lib/audit";
import { encryptField } from "@/lib/crypto";
import { notFound } from "@/lib/errors";
import { cursorArgs, toPage, type PageQuery } from "@/lib/pagination";
import type { CreateClientInput } from "@/features/clients/schemas";
import type { Page, WorkspaceContext } from "@/types";

export interface ClientDto {
  id: string;
  name: string;
  billingEmail: string;
  currency: string;
  hasTaxId: boolean;
  createdAt: Date;
}

export async function listClients(
  ctx: WorkspaceContext,
  query: PageQuery,
): Promise<Page<ClientDto>> {
  assertCan(ctx, "client:read");
  return withTenant(ctx, async (tx) => {
    const rows = await tx.client.findMany({
      where: { workspaceId: ctx.workspaceId, deletedAt: null },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      ...cursorArgs(query.cursor, query.limit),
    });
    const page = toPage(rows, query.limit);
    return {
      nextCursor: page.nextCursor,
      items: page.items.map((c) => ({
        id: c.id,
        name: c.name,
        billingEmail: c.billingEmail,
        currency: c.currency,
        hasTaxId: c.taxIdEnc !== null,
        createdAt: c.createdAt,
      })),
    };
  });
}

export async function createClient(
  ctx: WorkspaceContext,
  input: CreateClientInput,
): Promise<{ id: string }> {
  assertCan(ctx, "client:write");
  return withTenant(ctx, async (tx) => {
    const client = await tx.client.create({
      data: {
        workspaceId: ctx.workspaceId,
        name: input.name,
        billingEmail: input.billingEmail,
        currency: input.currency,
        taxIdEnc: input.taxId ? encryptField(input.taxId) : null,
      },
    });
    await audit(tx, ctx, "client.create", "Client", client.id);
    return { id: client.id };
  });
}

/** Soft delete only. Financial history stays intact. */
export async function archiveClient(
  ctx: WorkspaceContext,
  id: string,
): Promise<void> {
  assertCan(ctx, "client:write");
  await withTenant(ctx, async (tx) => {
    const { count } = await tx.client.updateMany({
      where: { id, workspaceId: ctx.workspaceId, deletedAt: null },
      data: { deletedAt: new Date() },
    });
    if (count === 0) throw notFound("Client");
    await audit(tx, ctx, "client.archive", "Client", id);
  });
}
