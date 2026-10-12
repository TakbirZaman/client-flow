# Production runbook

This is an executable deployment configuration, not a record that a server was deployed. It needs a Linux host with Docker Compose, a domain you control, and provider credentials. Back up an existing installation before changing it.

## First deployment

1. Extract this project on the host. Keep the code and `.env.production` readable only by administrators.
2. Run `npm ci`, then `npm run setup:production`. The generator creates independent secrets and refuses to overwrite an existing file.
3. Edit `.env.production`: set APP_HOST, ACME_EMAIL, EMAIL_FROM and the provider credentials you intend to enable. The three generated database/Redis passwords are hexadecimal so they can safely appear in connection URLs. Do not replace them with unescaped punctuation.
4. Point APP_HOST's DNS A/AAAA records at the host. Only ports 80 and 443 need public inbound access. Remove an AAAA record if the host does not serve IPv6.
5. Run `npm run check:release` (or `npm run check:release -- --strict` to require every optional provider), then `docker compose --env-file .env.production -f compose.production.yml config --quiet`.
6. Run `docker compose --env-file .env.production -f compose.production.yml up -d --build`. The migration container must succeed before web and worker start. Caddy requests and renews HTTPS certificates for the configured hostname.
7. Check `docker compose --env-file .env.production -f compose.production.yml ps` and logs for `migrate`, `web`, `worker`, and `caddy`.
8. Request `https://YOUR_HOST/api/health/ready`. It returns 200 only when database, Redis and a recent worker heartbeat are available. It returns 503 without exposing connection details. `/api/health/live` checks only that the web process responds.
9. Complete signup, enable 2FA, create a client, and run the staging acceptance flows in VALIDATION.md. Do not seed the demo account into production.

Only the migration service receives the database-owner connection. Web and worker use the restricted role. PostgreSQL and Redis have no published host ports. Uploads, database, Redis AOF, and certificate state use persistent volumes. The web and worker processes run as an unprivileged user.

The included Docker image targets web, worker and migration processes. Build contexts exclude local secrets and private uploads. Container health checks report failures but Docker restart policies do not automatically restart a merely unhealthy process; configure your host monitor/orchestrator to alert and remediate.

## Agency portal domains

Add a domain under Portal brand and publish the displayed `_clientflow` TXT record. Verify it in the app, point the hostname at your host, then copy `deploy/portal-domains/portal.example.txt` to a `.caddy` file in the same directory. Replace its hostname. Restart Caddy with the same Compose command and `restart caddy`.

The portal configuration serves only `/portal/*`, static assets and the favicon. Administrative paths return 404. The application also verifies that the hostname belongs to the workspace identified by the portal token. Certificate issuance requires working public DNS and reachable ports 80/443. Never enable arbitrary on-demand hostname issuance.

## Backups and restore drill

Run `bash deploy/backup.sh /private/backups`. The script stops web and worker during a coordinated PostgreSQL/upload checkpoint, writes a custom-format database dump and upload archive, writes hashes, and restarts the services even on failure. This introduces a short maintenance window. The output contains customer data: encrypt it before offsite storage and restrict access. Do not commit it or upload it as a diagnostic artifact.

Schedule backups on the host according to your chosen RPO; monitor exit status and free disk. Keep `.env.production`/encryption keys in your secret manager separately. Rotating the database passwords in the environment file does not change existing PostgreSQL roles: coordinate a SQL password rotation and application restart.

Restore into a **new, isolated Compose project**, never over a running customer database:

1. Verify the archive checksums and provision a separate host/Compose project and secret file. Start its PostgreSQL and Redis services only. Do not route public DNS to it.
2. Restore the database using `pg_restore --no-owner --exit-on-error -U clientflow -d clientflow` through `docker compose ... exec -T postgres`, with the dump on stdin. The database must be empty; do not run migrations first on the restore target.
3. Restore uploads with the web image's `tar` command into its fresh uploads volume while web remains stopped. Preserve file ownership for UID 1000, the image's `node` user.
4. Use the original FIELD_ENCRYPTION_KEY so encrypted provider and TOTP secrets remain readable. Reapply `prisma/sql/rls.sql` as the owner if role grants differ.
5. Start migrations, then web/worker with provider credentials disabled or sandboxed. Test login, tenant access and a sample file. Record start/end times, database/upload dates, observed recovery time and missing-data interval.
6. Obtain approval for a production cutover only after the drill succeeds. The configuration does not itself prove the backups can be restored.

## Release and incident operation

Before release, run the CI job against its native PostgreSQL service and review all results. Apply migrations before starting the new application version. If a release fails, restore the previous application image only when it is compatible with the new schema; otherwise use the tested recovery procedure.

Monitor readiness, worker error logs, terminal Outbox failures, pending-job age, disk usage, Redis memory and backup completion. Workers retain only 100 successful and 1,000 failed maintenance queue jobs; application delivery evidence remains in Outbox/AuditLog.

See SECURITY-READINESS.md and OPERATIONS-EVIDENCE.md for owner assignments and evidence. No independent audit or public deployment has been performed by generating these files.

References: [Caddy HTTPS](https://caddyserver.com/docs/quick-starts/https), [reverse proxy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy).
