-- prisma/sql/rls.sql
-- Idempotent. Run after every `prisma migrate` (npm run db:rls).
-- Every tenant table: FORCE RLS + policy keyed on the per-transaction setting
-- app.workspace_id (set by withTenant() in src/lib/db.ts).
-- No setting => NULL comparison => zero rows. Fail closed.

DO $$
DECLARE
  t text;
  tenant_tables text[] := ARRAY[
    'Client','Contact','Project','Task','Comment','TimeEntry','Invoice','InvoiceItem',
    'CapacityAllocation','Integration','WebhookEndpoint','Outbox','Template','Payment','Proposal','Contract','Automation','AutomationRun','File','AuditLog','AiUsage','IdempotencyKey'
  ];
BEGIN
  FOREACH t IN ARRAY tenant_tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I
         USING ("workspaceId" = current_setting(''app.workspace_id'', true))
         WITH CHECK ("workspaceId" = current_setting(''app.workspace_id'', true))', t);
  END LOOP;
END $$;

-- Financial + audit integrity: AuditLog is append-only.
CREATE OR REPLACE FUNCTION forbid_audit_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'AuditLog is append-only';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS audit_immutable ON "AuditLog";
CREATE TRIGGER audit_immutable
  BEFORE UPDATE OR DELETE ON "AuditLog"
  FOR EACH ROW EXECUTE FUNCTION forbid_audit_mutation();

-- Least-privilege grants for the app role (no DDL, no superuser).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'clientflow_app') THEN
    GRANT USAGE ON SCHEMA public TO clientflow_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO clientflow_app;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO clientflow_app;
    REVOKE UPDATE, DELETE ON "AuditLog" FROM clientflow_app;
  END IF;
END $$;

-- Prevent two owners even when application code is raced.
CREATE UNIQUE INDEX IF NOT EXISTS "Membership_one_owner" ON "Membership" ("workspaceId") WHERE role = 'OWNER';
-- Tenant-aware FK pairs prevent cross-tenant references even if a service misses a guard.
DO $$
DECLARE r record;
BEGIN
 FOR r IN SELECT * FROM (VALUES
  ('Client','workspaceId'),('Project','workspaceId'),('Task','workspaceId'),('Invoice','workspaceId'),('Proposal','workspaceId'),('Automation','workspaceId')
 ) AS targets(tbl,col) LOOP
  EXECUTE format('CREATE UNIQUE INDEX IF NOT EXISTS %I ON %I (id, "workspaceId")',r.tbl||'_id_workspace_unique',r.tbl);
 END LOOP;
 FOR r IN SELECT * FROM (VALUES
  ('Contact','clientId','Client'),('Project','clientId','Client'),('Task','projectId','Project'),('Comment','taskId','Task'),('TimeEntry','taskId','Task'),('Invoice','clientId','Client'),('InvoiceItem','invoiceId','Invoice'),('Payment','invoiceId','Invoice'),('Proposal','clientId','Client'),('Contract','proposalId','Proposal'),('AutomationRun','automationId','Automation'),('File','projectId','Project'),('CapacityAllocation','projectId','Project')
 ) AS rels(child,col,parent) LOOP
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname=r.child||'_tenant_fk') THEN
   EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (%I, "workspaceId") REFERENCES %I (id, "workspaceId")',r.child,r.child||'_tenant_fk',r.col,r.parent);
  END IF;
 END LOOP;
END $$;
