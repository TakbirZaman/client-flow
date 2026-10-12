import { resolveTxt } from "node:dns/promises";
import { z } from "zod";
import { prisma, withTenant } from "@/lib/db";
import { assertManager } from "@/lib/manage";
import { forbidden, conflict } from "@/lib/errors";
import { audit } from "@/lib/audit";
import { getConfig } from "@/lib/config";
import type { WorkspaceContext } from "@/types";
export const brandingSchema = z.object({
  name: z.string().trim().min(1).max(100),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  logoUrl: z.union([
    z.literal(""),
    z
      .string()
      .url()
      .max(2000)
      .refine((v) => new URL(v).protocol === "https:"),
  ]),
});
export async function requireAgency(ctx: WorkspaceContext) {
  await assertManager(ctx);
  const w = await prisma.workspace.findUniqueOrThrow({
    where: { id: ctx.workspaceId },
  });
  if (!["AGENCY", "ENTERPRISE"].includes(w.plan))
    throw forbidden("White-label portals require Agency or Enterprise");
  return w;
}
export async function saveBranding(ctx: WorkspaceContext, raw: unknown) {
  await requireAgency(ctx);
  const branding = brandingSchema.parse(raw);
  await withTenant(ctx, async (tx) => {
    await tx.workspace.update({
      where: { id: ctx.workspaceId },
      data: { brandingJson: branding },
    });
    await audit(tx, ctx, "portal.branding", "Workspace", ctx.workspaceId);
  });
}
export async function addDomain(ctx: WorkspaceContext, value: string) {
  await requireAgency(ctx);
  const hostname = z
    .string()
    .trim()
    .toLowerCase()
    .max(253)
    .regex(/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/)
    .parse(value);
  if (hostname === new URL(getConfig().APP_URL).hostname)
    throw conflict("Use a separate portal hostname");
  const existing = await prisma.domain.findUnique({ where: { hostname } });
  if (existing && existing.workspaceId !== ctx.workspaceId)
    throw conflict("Hostname already registered");
  await prisma.domain.upsert({
    where: { hostname },
    create: { workspaceId: ctx.workspaceId, hostname },
    update: {},
  });
}
export async function verifyDomain(ctx: WorkspaceContext, id: string) {
  await requireAgency(ctx);
  const d = await prisma.domain.findFirstOrThrow({
    where: { id, workspaceId: ctx.workspaceId },
  });
  const values = await resolveTxt(`_clientflow.${d.hostname}`).catch(() => []);
  if (!values.some((v) => v.join("") === d.verificationToken))
    throw conflict("DNS verification record not found");
  await prisma.domain.update({
    where: { id: d.id },
    data: { verifiedAt: new Date() },
  });
}
export async function removeDomain(ctx: WorkspaceContext, id: string) {
  await requireAgency(ctx);
  await prisma.domain.deleteMany({
    where: { id, workspaceId: ctx.workspaceId },
  });
}
export async function portalBranding(workspaceId: string) {
  const w = await prisma.workspace.findUniqueOrThrow({
    where: { id: workspaceId },
  });
  return ["AGENCY", "ENTERPRISE"].includes(w.plan)
    ? brandingSchema.safeParse(w.brandingJson).data
    : null;
}
export async function validatePortalHost(workspaceId: string, host: string) {
  const canonical = new URL(getConfig().APP_URL).host;
  if (host.toLowerCase() === canonical.toLowerCase()) return true;
  const d = await prisma.domain.findUnique({
    where: { hostname: host.toLowerCase().split(":")[0] },
  });
  if (!d?.verifiedAt || d.workspaceId !== workspaceId) return false;
  const w = await prisma.workspace.findUnique({
    where: { id: workspaceId },
    select: { plan: true },
  });
  return w && ["AGENCY", "ENTERPRISE"].includes(w.plan);
}
