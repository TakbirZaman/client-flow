import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, afterAll, describe, it, expect } from "vitest";
let db: PGlite;
const tenantTables = [
  "Client",
  "Contact",
  "Project",
  "Task",
  "Comment",
  "TimeEntry",
  "Invoice",
  "InvoiceItem",
  "Payment",
  "Proposal",
  "Contract",
  "Automation",
  "AutomationRun",
  "File",
  "AuditLog",
  "AiUsage",
  "IdempotencyKey",
  "CapacityAllocation",
  "Integration",
  "WebhookEndpoint",
  "Outbox",
  "Template",
];
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`CREATE ROLE clientflow_app LOGIN;`);
  await db.exec(
    readFileSync(
      "prisma/migrations/20261010000000_initial/migration.sql",
      "utf8",
    ),
  );
  await db.exec(
    readFileSync(
      "prisma/migrations/20261010000050_product_extensions/migration.sql",
      "utf8",
    ),
  );
  await db.exec(
    readFileSync(
      "prisma/migrations/20261010000100_security/migration.sql",
      "utf8",
    ),
  );
  await db.exec(`INSERT INTO "Workspace" (id,name,slug) VALUES ('a','A','a'),('b','B','b');
 INSERT INTO "User" (id,email) VALUES ('u','u@test.dev'),('v','v@test.dev');
 INSERT INTO "Membership" (id,"userId","workspaceId",role) VALUES ('m','u','a','OWNER');
 INSERT INTO "Client" (id,"workspaceId",name,"billingEmail","updatedAt") VALUES ('ca','a','Secret','a@test.dev',NOW()),('cb','b','Other','b@test.dev',NOW());`);
}, 30000);
afterAll(async () => db.close());
async function tenant<T>(id: string, fn: () => Promise<T>) {
  await db.exec("BEGIN; SET LOCAL ROLE clientflow_app;");
  await db.query("SELECT set_config('app.workspace_id',$1,true)", [id]);
  try {
    const result = await fn();
    await db.exec("COMMIT");
    return result;
  } catch (e) {
    await db.exec("ROLLBACK");
    throw e;
  }
}
describe("committed migrations on PostgreSQL WASM engine", () => {
  it.each(tenantTables)(
    "%s enables and forces row-level security",
    async (table) => {
      const r = await db.query<{
        relrowsecurity: boolean;
        relforcerowsecurity: boolean;
      }>(
        `SELECT relrowsecurity,relforcerowsecurity FROM pg_class WHERE relname=$1`,
        [table],
      );
      expect(r.rows[0]).toEqual({
        relrowsecurity: true,
        relforcerowsecurity: true,
      });
    },
  );
  it("fails closed without a tenant setting", async () => {
    await db.exec("BEGIN; SET LOCAL ROLE clientflow_app;");
    try {
      expect((await db.query('SELECT * FROM "Client"')).rows).toHaveLength(0);
    } finally {
      await db.exec("ROLLBACK");
    }
  });
  it("hides another tenant even with a known ID", async () =>
    tenant("b", async () =>
      expect(
        (await db.query(`SELECT * FROM "Client" WHERE id='ca'`)).rows,
      ).toHaveLength(0),
    ));
  it("shows own rows", async () =>
    tenant("a", async () =>
      expect((await db.query(`SELECT * FROM "Client"`)).rows).toHaveLength(1),
    ));
  it("rejects cross-tenant inserts", async () =>
    expect(
      tenant("b", () =>
        db.exec(
          `INSERT INTO "Client" (id,"workspaceId",name,"billingEmail","updatedAt") VALUES ('bad','a','Bad','x@y.dev',NOW())`,
        ),
      ),
    ).rejects.toThrow());
  it("rejects cross-tenant foreign keys", async () =>
    expect(
      tenant("b", () =>
        db.exec(
          `INSERT INTO "Project" (id,"workspaceId","clientId",name,"updatedAt") VALUES ('bad-project','b','ca','Injected',NOW())`,
        ),
      ),
    ).rejects.toThrow());
  it("prevents two workspace owners", async () =>
    expect(
      db.exec(
        `INSERT INTO "Membership" (id,"userId","workspaceId",role) VALUES ('m2','v','a','OWNER')`,
      ),
    ).rejects.toThrow());
  it("makes audit records immutable", async () => {
    await tenant("a", () =>
      db.exec(
        `INSERT INTO "AuditLog" (id,"workspaceId",action,entity,"entityId") VALUES ('audit','a','test','Test','1')`,
      ),
    );
    await expect(
      tenant("a", () => db.exec(`DELETE FROM "AuditLog" WHERE id='audit'`)),
    ).rejects.toThrow();
  });
  it("rolls back outbox work with its parent transaction", async () => {
    await expect(
      tenant("a", async () => {
        await db.exec(
          `INSERT INTO "Outbox" (id,"workspaceId",kind,payload,"dedupeKey") VALUES ('rollback','a','email','{}','rollback')`,
        );
        throw new Error("abort");
      }),
    ).rejects.toThrow();
    expect(
      (await db.query(`SELECT * FROM "Outbox" WHERE id='rollback'`)).rows,
    ).toHaveLength(0);
  });
  it("deduplicates persistent events", async () => {
    await tenant("a", () =>
      db.exec(
        `INSERT INTO "Outbox" (id,"workspaceId",kind,payload,"dedupeKey") VALUES ('event','a','event','{}','unique')`,
      ),
    );
    await expect(
      tenant("a", () =>
        db.exec(
          `INSERT INTO "Outbox" (id,"workspaceId",kind,payload,"dedupeKey") VALUES ('duplicate','a','event','{}','unique')`,
        ),
      ),
    ).rejects.toThrow();
  });
  it("does not leak new outbox rows to other workspaces", async () =>
    tenant("b", async () =>
      expect((await db.query('SELECT * FROM "Outbox"')).rows).toHaveLength(0),
    ));
  it("can reapply security SQL", async () => {
    await db.exec(readFileSync("prisma/sql/rls.sql", "utf8"));
    await db.exec(readFileSync("prisma/sql/integrity.sql", "utf8"));
  });
});
