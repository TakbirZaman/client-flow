# Security and SOC 2 preparation

This package provides engineering controls and a preparation checklist. It is not SOC 2 certification, a completed audit, or legal advice. Assign accountable people, collect dated evidence, and agree scope with an independent auditor.

| Control area | Implemented evidence | Operational work still required |
|---|---|---|
| Tenant access | Restricted database role, forced RLS, service permissions, composite tenant foreign keys, database tests | Review privileged DB accounts and deployment credentials; run tests on the deployed PostgreSQL version |
| User access | Password hashing, TOTP with replay prevention, recovery-code consumption, invitations, current membership checks, owner transfer | Joiner/mover/leaver procedure, quarterly access review, enforce MFA for infrastructure administrators |
| Change management | Lockfiles, migrations, CI, unit/database/service/E2E tests | Protected branches, independent review, release approvals and evidence retention |
| Auditability | Append-only AuditLog and in-app evidence view | Central logs, access restrictions, time synchronization, retention schedule and alerting |
| Secrets | Encrypted integration tokens/TOTP secrets, hashed public tokens and mobile sessions | Secret manager, key rotation procedure, backup keys, provider credential rotation |
| Availability | Durable event outbox, retries, failed-job history | Monitor worker heartbeat, queue age, database backups, Redis health, disk usage and incident response |
| Backups | PostgreSQL migrations are reproducible | Automated encrypted backups of database AND upload volume; quarterly restore drill; record RPO/RTO |
| Vendor management | Integration connection inventory | Review Stripe, email, AI, hosting and accounting provider agreements, data locations and sub-processors |
| Data handling | Upload allowlist/size limits, authorization on download, no public upload directory | Malware scanning/quarantine, retention and deletion workflows, customer consent for AI processing |
| Incident management | Event history and access data | Incident owner, on-call contacts, severity levels, tabletop exercise, notification procedures |

## Suggested evidence folder

Maintain dated access reviews, approved changes, CI outputs, restore-drill results, incident exercises, vendor reviews, vulnerability remediation records, security training records, and risk-register approvals. Never include secrets or unredacted customer data.

## Deployment boundaries

- Use separate migration-owner and application DB credentials. Never run the web app or worker as a superuser, table owner, or role with BYPASSRLS.
- Use an HTTPS reverse proxy that overwrites untrusted forwarding headers. IP rate limiting assumes a trusted proxy. Application-level membership checks remain mandatory even with middleware.
- Do not expose the database, Redis, or upload volume publicly. The app and worker must share the same persistent upload storage.
- Rate limiting fails closed during Redis failure. Monitor Redis and use durable/persistent Redis for queue schedules.
- White-label DNS verification does not provision a TLS certificate. Route only the portal paths on custom hosts; keep authentication and administration on APP_URL.
- Outgoing hooks allow public HTTPS IPv4 destinations on port 443, pin the resolved IP, and reject redirects. Enforce egress restrictions at the network layer too.
- Delivery is at least once. Receivers must deduplicate event IDs. Email uses Resend idempotency for outbox jobs; provider retention windows still apply.
- API keys retain workspace ADMIN authority. Issue them only to trusted automation; scoped keys and workspace-wide MFA enforcement remain future hardening.
- User sessions last seven days. Removing membership blocks workspace access immediately; credential/session-wide invalidation after account compromise is an operational gap.
- File signature checks are not malware scanning. PDFs are downloaded as attachments and not rendered inline.
