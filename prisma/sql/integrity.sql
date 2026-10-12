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
