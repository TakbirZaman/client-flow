// src/app/(app)/settings/security/page.tsx
import { ActionForm } from "@/components/action-form";
import { Button, Card, Input, PageHeader } from "@/components/ui";
import {
  confirmTwoFactorAction,
  disableTwoFactorAction,
  startTwoFactorAction,
} from "@/features/auth/actions";
import { getTwoFactorStatus } from "@/features/auth/two-factor";
import { requireContextOrRedirect } from "@/lib/session";

export default async function SecurityPage(): Promise<JSX.Element> {
  const ctx = await requireContextOrRedirect();
  const status = await getTwoFactorStatus(ctx.userId);
  return (
    <>
      <PageHeader title="Security" />
      <Card title="Two-factor authentication" className="max-w-xl">
        {status.enabled ? (
          <>
            <p className="mb-1 text-sm text-green-700">
              On. {status.recoveryCodesLeft} recovery codes left.
            </p>
            <p className="mb-4 text-xs text-slate-500">
              Enter a current code (or a recovery code) to turn it off.
            </p>
            <ActionForm
              action={disableTwoFactorAction}
              submitLabel="Turn off"
              resetOnSuccess
            >
              <Input
                label="Code"
                name="code"
                autoComplete="one-time-code"
                required
              />
            </ActionForm>
          </>
        ) : status.setup ? (
          <>
            <p className="mb-3 text-sm">
              Scan this QR code with Google Authenticator, 1Password, Authy or
              similar, then enter the 6-digit code.
            </p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={status.setup.qrDataUrl}
              alt="Two-factor QR code"
              width={192}
              height={192}
              className="mb-2 rounded border border-slate-200"
            />
            <p className="mb-4 break-all text-xs text-slate-500">
              Can&apos;t scan? Enter this key manually:{" "}
              <span className="font-mono">{status.setup.secret}</span>
            </p>
            <ActionForm action={confirmTwoFactorAction} submitLabel="Turn on">
              <Input
                label="6-digit code"
                name="code"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                autoComplete="one-time-code"
                required
              />
            </ActionForm>
          </>
        ) : (
          <>
            <p className="mb-4 text-sm text-slate-600">
              Add a second step at sign-in using an authenticator app. Strongly
              recommended for owners and anyone who can see invoices.
            </p>
            <form action={startTwoFactorAction}>
              <Button type="submit">Set up two-factor</Button>
            </form>
          </>
        )}
      </Card>
    </>
  );
}
