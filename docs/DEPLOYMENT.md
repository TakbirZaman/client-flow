# Deployment and migration guide

## Fresh local installation

Use Node 20.19+ (Node 22 LTS recommended) and Docker Desktop. On Windows, run commands in PowerShell or WSL with Docker integration enabled.

1. Copy `.env.example` to `.env` and generate independent AUTH_SECRET and FIELD_ENCRYPTION_KEY values. Both can be generated with `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`.
2. Start PostgreSQL and Redis: `docker compose up -d`.
3. Install exact dependencies: `npm ci`.
4. Apply committed migrations: `npm run db:deploy`. This includes tenant security policies and integrity constraints. No initial migration generation is needed.
5. Optional development demo: `npm run db:seed`. This creates demo@clientflow.dev / Passw0rd!demo. Never seed this account in production.
6. Start the web app with `npm run dev` and, in a second terminal, `npm run worker`.
7. Visit http://localhost:3000. Add provider credentials only for features you want to use.

`db:migrate` is for authoring future migrations locally, not production deployment. `db:rls` reapplies policies if the app DB role was created after migrations; it is not a substitute for applying migrations.

## Existing database without migration history

Back up the database and uploads first. The first committed migration represents the original uploaded schema; the second adds product extensions; the third installs security constraints.

If and only if your existing database exactly matches the original uploaded schema, mark the baseline applied:

```bash
npx prisma migrate resolve --applied 20261010000000_initial
npm run db:deploy
```

Before resolving, compare the actual schema with the original migration and review drift. If tables have additional changes, reconcile them in a dedicated migration first. Do not run `migrate reset` or `db push --accept-data-loss` against customer data. Security migration failure can expose existing cross-tenant relationships or duplicate owners; investigate those rows instead of dropping the constraints.

## Production

For the included Docker/Caddy configuration, secret generation, health checks and backup procedure, follow [PRODUCTION-RUNBOOK.md](PRODUCTION-RUNBOOK.md).

- `APP_URL` must be the canonical HTTPS app origin. Configure `AUTH_TRUST_HOST=true` only behind your trusted ingress.
- Set `DATABASE_URL` to the restricted application role and `DIRECT_URL` to the migration owner. Keep the owner credential out of the web runtime when possible.
- `npm ci`, `npm run db:deploy`, `npm run verify`, `npm run test:integration`, `npm run build`, then `npm start` plus a separate `npm run worker` process.
- Set `UPLOAD_DIR` to a persistent private volume. The current upload implementation uses the filesystem, not S3. Stateless/serverless ephemeral filesystems are unsuitable. Scale-out instances must share the same private volume.
- Serve only verified portal hostnames through your reverse proxy. Keep administrative paths on the canonical hostname. Provision TLS and hostname routing separately.
- Enable durable Redis storage, database backups, alerts for outbox jobs with eight failed attempts, and an independent process supervisor for web and worker.
- Validate Stripe Connect with test-mode accounts, delayed payments, duplicate delivery and account.updated before accepting live payments.
- Configure OAuth callback URLs and provider app approvals as described in INTEGRATIONS.md.
- Run Playwright in CI with `npx playwright install --with-deps chromium` and `npm run test:e2e`.

The default Compose passwords are development-only. Create different database credentials for production. Do not publish port 5432 or 6379 on a production network.

## Mobile

See `mobile/README.md`. The archive includes Expo source and a dependency lockfile. Android/iOS builds need their native SDKs, unique identifiers, signing credentials and device tests. It is not an APK, IPA, or app-store release.
