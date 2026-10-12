# Operations and security evidence workbook

These are unapproved operating templates. Fill in accountable people and dates before adopting them. Do not mark controls as operating until evidence exists. This file is not an audit report.

## Ownership and access

| Responsibility | Named owner | Backup | Review date |
|---|---|---|---|
| Service and customer incidents | To assign | To assign | To schedule |
| Infrastructure and secrets | To assign | To assign | To schedule |
| Security and access review | To assign | To assign | To schedule |
| Backups and restoration | To assign | To assign | To schedule |
| Vendor and privacy review | To assign | To assign | To schedule |

Require MFA for hosting, source control, domain registrar and payment-provider administrators. Record the reason and approval for privileged access. Remove departing members, revoke API/provider credentials they controlled, and review sessions. Review access quarterly and retain dated reviewer approvals.

## Incident record template

- Incident ID, UTC discovery time, reporter and incident owner:
- Affected environments/customers/data and evidence supporting the scope:
- Severity and customer impact:
- Containment actions and approval:
- Evidence locations and access restrictions (no secrets in tickets):
- Recovery verification and service-restoration time:
- Required contractual notifications, decision owner and actual sent dates:
- Root cause, corrective actions, accountable owners and due dates:
- Post-incident review approval:

Exercise this procedure in staging. Preserve logs, avoid deleting evidence, and confirm tenant boundaries before restoring service. Notification obligations need review for your jurisdiction and customer contracts; no universal deadline is assumed here.

## Backup drill record template

- Backup identifiers, date, checksums and encrypted storage location:
- Target recovery point/time agreed by the service owner:
- Isolated restore target and credential custodian:
- Restore start/end time:
- Database and upload verification results:
- Login, tenant isolation, file download and worker checks:
- Measured data-loss interval and recovery duration:
- Defects, assigned corrective actions and reviewer approval:

## Release evidence

Retain the commit/archive checksum, CI run, native PostgreSQL integration results, dependency scan, migration plan, code review, release approver, rollout time and rollback decision. Store private evidence in your controlled system; the project archive is not an evidence repository.

## Initial risk register

| Risk | Current mitigation | Required action | Owner/status |
|---|---|---|---|
| Native database deployment unverified | PGlite tests and native-PostgreSQL CI configuration | Run CI/staging and retain results | Unassigned/open |
| Provider credentials unavailable | Encrypted token storage and synthetic tests | Configure sandbox accounts and complete acceptance tests | Unassigned/open |
| Backup recovery unproven | Coordinated backup script and restore runbook | Perform isolated restore drill | Unassigned/open |
| Uploaded malware | Signature/size allowlist and authenticated attachment downloads | Evaluate and implement quarantine/scanning policy | Unassigned/open |
| Overprivileged automation keys | Keys limited to their workspace | Implement granular scopes if required | Unassigned/open |
| Session response after compromise | Membership revocation and mobile expiry | Add global session revocation procedure/control | Unassigned/open |
| Accounting discrepancies | Accounting integration currently read-only | Specify and implement reconciliation before enabling writes | Unassigned/open |

SOC 2 completion requires organizational controls, sustained evidence and an independent assessment. Code and these templates cannot substitute for that work.
