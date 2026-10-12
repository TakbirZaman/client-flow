# Remaining work and access needed

## External execution

- Hosting: provide a Linux server/repository deployment target and a domain you control. No public deployment has been performed.
- Native database: run the included CI job or Compose setup against PostgreSQL; the local test database was PGlite. Docker images and Compose were not run in this environment.
- Providers: configure Stripe Connect test-mode keys/webhook secret, a verified Resend sending domain, and OAuth apps for Google, Slack, QuickBooks, Xero and Calendly. Complete real callback, expiry, revocation and payment/email flows. The AI features require an Anthropic key. Keep secrets in the host secret manager or protected environment files, not chat.
- TLS: point DNS at the host, verify Agency portal TXT records, configure the included Caddy host blocks and confirm certificate issuance.
- Operations: perform an isolated database/upload restore drill, configure monitoring and confirm worker recovery after restarts.
- Mobile: supply Expo/Apple/Google account setup and signing credentials; build APK/AAB/IPA and test physical devices. EAS profiles and source are included.
- SOC 2: assign people, adopt policies, collect operational evidence and engage an independent assessor. The engineering workbook is not certification.

## Product capabilities still outside the implemented scope

QuickBooks/Xero are read-only and have no bidirectional reconciliation. Refund/dispute reconciliation, paid template sales/moderation, upload malware scanning, granular API-key scopes and global session revocation are not implemented. Mobile supports daily work and simple invoice drafts but does not replicate every web workflow. These are feature-development tasks, not configuration steps.

The running worker retry failure has been fixed. The new deployment tooling and mobile changes are included in this archive. See VALIDATION.md for the exact checked and unchecked behavior.
