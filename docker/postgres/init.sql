-- Runs once on first container start. The app role is NOT a superuser and does
-- NOT own the tables, so FORCE ROW LEVEL SECURITY applies to it.
CREATE ROLE clientflow_app LOGIN PASSWORD 'clientflow_app' NOSUPERUSER NOBYPASSRLS;
GRANT CONNECT ON DATABASE clientflow TO clientflow_app;
