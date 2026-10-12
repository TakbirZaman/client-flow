# Validation record — 12 October 2026

## Checks completed

| Check | Result | Scope |
|---|---|---|
| Strict TypeScript | Passed | Web app, routes, workers and tests |
| ESLint | Passed with no warnings | Application source |
| Unit tests | 77 passed | Money, roles, automation rules, TOTP, crypto, pagination, operations and AI calculations |
| Migration/security tests | 33 passed | All three migrations applied to PGlite; forced RLS on tenant tables, cross-tenant writes, tenant-aware foreign keys, single owner, immutable audit log and outbox rollback/deduplication |
| Service integration tests | 15 passed | Prisma against PGlite's PostgreSQL socket plus real Redis 7; restricted DB role, password auth, tenant workflows, invoice/proposal transactions, synthetic Stripe signatures/replays/currency checks, files, templates, branding gates, capacity, cost currency mismatch, TOTP/recovery, invitations, ownership, mobile session permissions, outbox and rate limiting |
| Mobile API integration | 1 passed | Client/project/task creation, task status, time logging, role/tenant rejection and workspace session rotation |
| Running BullMQ worker | 1 passed | Real Redis, scheduled jobs, overdue processing, failed-email backoff, stable retry key, heartbeat readiness and clean worker close; email HTTP responses mocked |
| Playwright browser smoke | 1 passed | Chromium: signup, client creation, invoice draft, analytics/integration/webhook pages, template creation, compliance page and narrow-screen dashboard |
| Mobile TypeScript | Passed | Expo companion source |
| Production dependency audit | 0 vulnerabilities reported | `npm audit --omit=dev`; a point-in-time package advisory check |
| Production build | Passed | Next.js production compilation, route generation and middleware |

There are 128 passing automated cases across the unit, database, service and browser suites. These are separate scopes, not 126 full browser journeys.

## What these results do not establish

The database execution environment was PGlite (PostgreSQL compiled to WebAssembly), including a PostgreSQL-wire socket for Prisma. It was **not a deployed native PostgreSQL instance**. The standalone tenant-isolation integration suite still needs to run against native PostgreSQL using the included CI/Compose setup. Production connection pools, concurrent load, failover and backup restoration were not exercised.

Redis ran locally as the real Redis server. The outbox dispatcher was exercised with a mocked email provider. The running BullMQ worker was also tested with real Redis and mocked email HTTP responses. Its retry comparison now uses UTC explicitly, fixing immediate retry when the DB timezone differed. Restart recovery, sustained load and real provider delivery still need staging verification.

Stripe tests used synthetic events signed with a test webhook secret. They did not create a real Connect account, run hosted checkout, or transfer funds. OAuth integrations were implemented and typechecked but were not connected to live Google, Slack, QuickBooks, Xero or Calendly accounts. No real email or Slack message was sent.

The browser smoke is one happy-path flow. Two-factor, invitation redemption and ownership transfer were exercised through services, not through complete browser journeys. Custom DNS, TLS, native mobile signing, device behavior and app-store distribution were not exercised.

## Remaining release work

1. Start native PostgreSQL and Redis, apply committed migrations, and run `npm run test:integration`. Use a fresh test database; never point tests at production data.
2. Run the production server and worker in staging. Complete signup, 2FA, invitations and account recovery through the UI; verify email links and delivery, retries, scheduled overdue processing and outbox failure alerts.
3. Configure Stripe test-mode Connect and run checkout success, asynchronous payment, duplicate webhook and disconnected-account scenarios. Refund and dispute reconciliation is not implemented.
4. Register OAuth applications and exercise consent, token renewal, revoked credentials and tenant/account selection with each provider. QuickBooks and Xero currently expose read-only invoice records; they are not bidirectional accounting sync.
5. Configure persistent upload storage and backup/restore. Add malware scanning before broader untrusted upload use if required by your operating policy.
6. Configure and test DNS routing/TLS for a verified Agency portal domain. The app verifies ownership and host matching; it does not purchase domains or provision certificates.
7. Build and sign the Expo companion, test physical iOS/Android devices and review store requirements. It supports common daily-work writes and workspace switching, but advanced web workflows are not all available natively.
8. Complete the organizational policies, evidence collection, access reviews and independent assessment in SECURITY-READINESS.md. SOC 2 preparation is not certification.

## Intentional product boundaries

Profitability uses current labor rates and paid invoice subtotals, excludes expenses/refunds and does not perform FX conversion. Cost/profit/margin are unavailable when recorded work has a missing rate or mismatched rate currency. Historical cost-rate snapshots are not stored.

The template marketplace is free community publishing/installing with explicit publication; paid sales and moderation are not included. Zapier supports outgoing Catch Hooks and the public API, not a published Zapier application. Uploads use a private local volume, not managed object storage. API keys have workspace ADMIN authority rather than granular scopes. AI budget metering is not an atomic provider-spend reservation.

See README.md for feature coverage and DEPLOYMENT.md for setup and migration instructions.

## Deployment artifacts added on 12 October

The archive now includes production Compose configuration, separate web/worker/migration images, Caddy HTTPS configuration, health endpoints, worker heartbeat, secret-generation and configuration-check scripts, a coordinated database/upload backup script, mobile EAS profiles and an operations evidence workbook. Docker/Compose and public DNS/TLS were not available here, so these deployment artifacts are not reported as deployed or container-tested. Backup scripts were syntax checked; a real backup/restore drill is still required.

Native PostgreSQL startup was blocked by this environment's unprivileged-user restriction (`runuser: cannot set groups: Operation not permitted`). No attempt was made to bypass that restriction. No live provider credentials, signing credentials or deployment host were supplied.
