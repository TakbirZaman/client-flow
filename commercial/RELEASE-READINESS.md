# ClientFlow — Commercial Release Readiness

Last reviewed: 2026-12-03

## Current evidence

The repository's validation record dated 2026-10-12 reports passing strict TypeScript, ESLint, 77 unit tests, 33 migration/security tests, 15 service integration tests, one mobile API integration test, one worker test, one Playwright smoke test, mobile typecheck, a production dependency audit, and a Next.js production build.

These are recorded results, not a fresh test run in this branch. Re-run the release checks against the exact release commit before distribution.

## Release blockers / owner actions

- Run the integration suite against native PostgreSQL and Redis; the existing validation record explicitly says native PostgreSQL isolation testing remains outstanding.
- Deploy a staging instance and verify signup, MFA, invitations, account recovery, email delivery, worker retries, and scheduled jobs end to end.
- Configure Stripe test-mode Connect and verify checkout and webhook scenarios. Refund and dispute reconciliation are not implemented.
- Test each OAuth provider with real sandbox/developer credentials. QuickBooks and Xero are read-only integrations, not bidirectional sync.
- Configure persistent upload storage and backup/restore; S3 and malware scanning are not included in the documented implementation.
- Verify custom-domain DNS and TLS in the target hosting environment; the application does not provision certificates.
- Build and test signed mobile packages on physical devices; the repository does not provide signed APK/IPA artifacts.
- Complete operational security evidence and independent assessment. SOC 2 preparation documentation is not certification.

## Product boundaries to disclose to buyers

- Advanced workflows remain in the web application; the mobile companion covers a narrower set of daily workflows.
- Stripe live payments require merchant credentials and onboarding.
- Email and third-party integrations require buyer-owned provider accounts and credentials.
- Accounting integrations are read-only.
- Uploads require persistent filesystem storage in the documented configuration.
- No refunds/disputes reconciliation, malware scanning, or automated certificate provisioning is included.

## Packaging checklist

- [ ] Re-run `npm run verify`, `npm run test:integration`, `npm run test:e2e`, mobile typecheck, and `npm run build` on the release commit.
- [ ] Run `npm run check:release` using fresh non-production secrets and a staging hostname.
- [ ] Confirm demo seed data is disabled in production.
- [ ] Review `.env.example`; ensure no real credentials or customer data are packaged.
- [ ] Build a clean source archive and install it using the documented deployment guide.
- [ ] Include setup, deployment, operations, backup, security-readiness, and known-limitations documentation.
- [ ] Record exact commit SHA, package checksum, test output, and unresolved limitations.

## Publication status

**NOT READY FOR PUBLICATION** — documentation and repository evidence identify staging, native PostgreSQL, live provider sandbox, backup/restore, and mobile distribution checks that must be completed for the intended release scope.

No marketplace submission or deployment has been performed.
