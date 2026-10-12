import { z } from "zod";
import { prisma, withTenant } from "@/lib/db";
import { assertCan } from "@/lib/permissions";
import { assertManager } from "@/lib/manage";
import { audit } from "@/lib/audit";
import { proposalContentSchema } from "@/features/proposals/schemas";
import { createProposal } from "@/features/proposals/service";
import { notFound, conflict } from "@/lib/errors";
import type { WorkspaceContext } from "@/types";
export async function saveTemplate(ctx: WorkspaceContext, raw: unknown) {
  assertCan(ctx, "proposal:write");
  const input = z
    .object({
      title: z.string().trim().min(1).max(160),
      content: z.string().max(120000),
    })
    .parse(raw);
  const content = proposalContentSchema.parse(JSON.parse(input.content));
  return withTenant(ctx, async (tx) => {
    const t = await tx.template.create({
      data: {
        workspaceId: ctx.workspaceId,
        title: input.title,
        contentJson: content,
      },
    });
    await audit(tx, ctx, "template.create", "Template", t.id);
    return t;
  });
}
export async function publishTemplate(
  ctx: WorkspaceContext,
  id: string,
  confirmation: string,
) {
  await assertManager(ctx);
  if (confirmation !== "PUBLISH")
    throw conflict("Type PUBLISH to confirm public sharing");
  return withTenant(ctx, async (tx) => {
    const t = await tx.template.findUnique({ where: { id } });
    if (!t) throw notFound("Template");
    await tx.marketplaceTemplate.create({
      data: {
        publisherWorkspaceId: ctx.workspaceId,
        title: t.title,
        contentJson: proposalContentSchema.parse(t.contentJson),
      },
    });
    await audit(tx, ctx, "template.publish", "Template", id);
  });
}
export async function installTemplate(ctx: WorkspaceContext, id: string) {
  assertCan(ctx, "proposal:write");
  const t = await prisma.marketplaceTemplate.findUnique({ where: { id } });
  if (!t) throw notFound("Template");
  return withTenant(ctx, (tx) =>
    tx.template.create({
      data: {
        workspaceId: ctx.workspaceId,
        title: t.title,
        contentJson: proposalContentSchema.parse(t.contentJson),
      },
    }),
  );
}
export async function unpublishTemplate(ctx: WorkspaceContext, id: string) {
  await assertManager(ctx);
  await prisma.marketplaceTemplate.deleteMany({
    where: { id, publisherWorkspaceId: ctx.workspaceId },
  });
}
export async function useTemplate(
  ctx: WorkspaceContext,
  id: string,
  clientId: string,
) {
  const t = await withTenant(ctx, (tx) =>
    tx.template.findUnique({ where: { id } }),
  );
  if (!t) throw notFound("Template");
  return createProposal(ctx, {
    title: t.title,
    clientId,
    ...proposalContentSchema.parse(t.contentJson),
  });
}
