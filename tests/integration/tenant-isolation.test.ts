// tests/integration/tenant-isolation.test.ts
// Needs a migrated DB with RLS applied (npm run db:setup).
//   DATABASE_URL = non-superuser app role   DIRECT_URL = owner (used only to seed)
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { WorkspaceContext } from "@/types";

const enabled = Boolean(process.env.DATABASE_URL && process.env.DIRECT_URL);

describe.skipIf(!enabled)("tenant isolation (RLS)", () => {
  const owner = new PrismaClient({ datasourceUrl: process.env.DIRECT_URL });
  let ctxA: WorkspaceContext;
  let ctxB: WorkspaceContext;
  let clientAId = "";
  const suffix = Date.now().toString(36);

  beforeAll(async () => {
    const mk = async (tag: string): Promise<WorkspaceContext> => {
      const user = await owner.user.create({
        data: { email: `${tag}-${suffix}@test.dev` },
      });
      const ws = await owner.workspace.create({
        data: { name: tag, slug: `${tag}-${suffix}` },
      });
      await owner.membership.create({
        data: { userId: user.id, workspaceId: ws.id, role: "OWNER" },
      });
      return { userId: user.id, workspaceId: ws.id, role: "OWNER" };
    };
    ctxA = await mk("a");
    ctxB = await mk("b");
    const client = await owner.client.create({
      data: {
        workspaceId: ctxA.workspaceId,
        name: "Secret Client",
        billingEmail: "x@y.z",
      },
    });
    clientAId = client.id;
  });

  afterAll(async () => {
    await owner.$disconnect();
  });

  it("hides tenant A rows from tenant B, even by primary key", async () => {
    const { withTenant } = await import("@/lib/db");
    const found = await withTenant(ctxB, (tx) =>
      tx.client.findUnique({ where: { id: clientAId } }),
    );
    expect(found).toBeNull();
  });

  it("returns zero rows when no tenant is set (fail closed)", async () => {
    const { prisma } = await import("@/lib/db");
    expect(await prisma.client.findMany()).toHaveLength(0);
  });

  it("rejects writes that target another workspace (WITH CHECK)", async () => {
    const { withTenant } = await import("@/lib/db");
    await expect(
      withTenant(ctxB, (tx) =>
        tx.client.create({
          data: {
            workspaceId: ctxA.workspaceId,
            name: "Injected",
            billingEmail: "i@j.k",
          },
        }),
      ),
    ).rejects.toThrow();
  });

  it("makes AuditLog append-only", async () => {
    const { withTenant } = await import("@/lib/db");
    const row = await withTenant(ctxA, (tx) =>
      tx.auditLog.create({
        data: {
          workspaceId: ctxA.workspaceId,
          action: "t",
          entity: "T",
          entityId: "1",
        },
      }),
    );
    await expect(
      withTenant(ctxA, (tx) =>
        tx.auditLog.update({
          where: { id: row.id },
          data: { action: "tampered" },
        }),
      ),
    ).rejects.toThrow();
  });
});
