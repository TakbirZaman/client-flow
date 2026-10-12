# ClientFlow

Client operations for freelancers and agencies. Next.js 15 App Router, TypeScript, PostgreSQL/Prisma, Redis/BullMQ, Auth.js, Stripe Connect and an Expo mobile companion.

## Start here

Read [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for fresh installs, existing databases and production deployment. See [docs/VALIDATION.md](docs/VALIDATION.md) for exactly what was verified and the remaining release gates.

```bash
cp .env.example .env
# Generate AUTH_SECRET and FIELD_ENCRYPTION_KEY, then edit .env.
docker compose up -d
npm ci
npm run db:deploy
npm run db:seed       # development demo only
npm run dev
# In a second terminal:
npm run worker
```

Demo account: `demo@clientflow.dev` / `Passw0rd!demo`. Do not seed the demo in production. Committed migrations now replace the original instruction to generate an initial migration.

## Feature coverage

| Area | Included | Boundaries |
|---|---|---|
| Foundation | Password auth, workspace membership/roles, invitations, TOTP and recovery codes, restricted DB role and forced RLS | Workspace-wide MFA enforcement and SSO are not included |
| Daily work | Clients, projects, tasks and time tracking | Existing feature workflows retained |
| Money | Invoice drafts, PDFs, client portal, Stripe Connect checkout, signed webhook processing | Live payments need credentials/onboarding; refunds/disputes are not reconciled |
| Proposals | Sections, prices, public signing, content digest, contract PDF, conversion to invoice | Electronic-signature legal suitability is not certified |
| Automations | Conditional email actions for paid/overdue invoices and accepted proposals | Worker required; at-least-once provider delivery |
| AI | Reviewed proposal/status/reminder drafts and deterministic project risk flags | Anthropic key needed; budget metering is not a provider billing guarantee |
| White-label | Agency/Enterprise logo URL, brand color/name, verified custom-domain records, portal host matching | DNS routing and HTTPS certificates require hosting setup |
| Analytics | Client-level paid revenue, labor-cost estimate, profit and margin; weekly member capacity and project allocations | Current member cost rates; expenses/refunds/historical rate snapshots excluded; no FX conversion |
| Integrations | Google Calendar, Slack, QuickBooks, Xero and Calendly OAuth, encrypted tokens, refresh and provider records; approved Slack messages | Accounting integrations are read-only; no automatic accounting reconciliation |
| Zapier/webhooks | Catch Hook compatibility, public API actions, signed outgoing events, retries and failure history | Not a published Zapier marketplace application |
| Templates | Visual template editor, private templates, public community copies, install/unpublish and create proposal | Free sharing; no paid-template billing or moderation workflow |
| Uploads | Private project PDF/PNG/JPEG files, 10 MiB limit, guarded downloads and deletion | Persistent filesystem required; S3 and malware scanning are not included |
| Mobile | Expo source, secure sessions, 2FA, workspace switching, clients/projects/tasks, time logging and simple invoice drafts | Not a signed APK/IPA; advanced workflows remain in the web app |
| Security operations | Ownership transfer with password confirmation, append-only audit evidence, SOC 2 preparation guide | Preparation is not certification; operational evidence and independent audit remain |

## Architecture

The web app is a modular monolith. Server actions and REST routes call `src/features/*/service.ts`. Tenant queries use `withTenant()` to set a transaction-local workspace ID, and PostgreSQL enforces RLS. Composite foreign keys stop tenant-owned children from referencing a parent in another workspace.

User, Workspace, Membership, invitation/token lookup, OAuth-state, mobile-session and explicitly published marketplace tables are deliberately outside tenant RLS; their access is guarded in services. Application credentials must never bypass RLS.

Critical invoice/proposal state changes persist an Outbox event in the same transaction. The worker processes these events, creates automation email jobs and signed webhook deliveries, retries failures, and leaves terminal failures visible at `/settings/webhooks`. Invoice/proposal sends, invitations and approved AI emails also write durable email jobs. Outbox email calls include a provider idempotency key; receivers should still assume at-least-once delivery.

## Commands

| Command | Purpose |
|---|---|
| `npm run verify` | Strict typecheck, lint, unit tests and PostgreSQL-WASM migration/security tests |
| `npm run test:integration` | Prisma services, auth, payment signatures, Redis and tenant-isolation tests; requires DB/Redis and both DB URLs |
| `npm run test:e2e` | Browser signup, client/invoice creation, new settings pages, template creation and narrow-screen layout |
| `npm run build` | Production build |
| `npm run db:deploy` | Apply committed migrations, security policies and integrity constraints |
| `npm run db:migrate` | Author future development migrations |
| `npm run db:rls` | Reapply policies/grants if the restricted role was created later |
| `npm run worker` | Start scheduled overdue sweeps and durable job delivery |
| `cd mobile && npm ci && npm run typecheck` | Check the standalone mobile source |

## Public API

Use `Authorization: Bearer cf_live_...`. Keys act as workspace ADMIN; grant them only to trusted integrations. Mobile tokens use current user membership permissions and expire after seven days.

| Endpoint | Behavior |
|---|---|
| `GET/POST /api/v1/clients` | List/create; cursor pagination |
| `GET/POST /api/v1/projects` | List/create |
| `GET/POST /api/v1/projects/:id/tasks` | List/create project tasks |
| `GET/POST /api/v1/invoices` | List/create; POST requires `Idempotency-Key` |
| `POST /api/v1/invoices/:id/send` | Persist invoice email job |
| `PATCH /api/v1/tasks/:id` | Update task status |
| `POST /api/v1/time` | Log time against a task |
| `GET/POST /api/mobile/workspaces` | List memberships / rotate session into another workspace |
| `POST /api/mobile/login` | Password login or second-factor completion; returns bearer session |
| `DELETE /api/mobile/session` | Revoke the supplied mobile bearer session |

Errors use `{ "error": { "code", "message", "details" } }` on the public API. Rate limiting fails closed if Redis is unavailable. Deploy behind a trusted proxy that overwrites client-supplied forwarding headers.

## Release guides

- [Production Compose, HTTPS and backup runbook](docs/PRODUCTION-RUNBOOK.md)
- [Operations evidence templates](docs/OPERATIONS-EVIDENCE.md)
- [Deployment and migration](docs/DEPLOYMENT.md)
- [Provider setup and webhook verification](docs/INTEGRATIONS.md)
- [Security and SOC 2 preparation](docs/SECURITY-READINESS.md)
- [Validation record and release gates](docs/VALIDATION.md)
- [Mobile companion](mobile/README.md)
