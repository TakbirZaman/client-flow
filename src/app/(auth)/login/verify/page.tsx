// src/app/(auth)/login/verify/page.tsx
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { Card, Input } from "@/components/ui";
import { verifyTwoFactorLoginAction } from "@/features/auth/actions";

export default async function VerifyPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}): Promise<JSX.Element> {
  if (!(await cookies()).get("cf_2fa")) redirect("/login");
  return (
    <main className="mx-auto mt-24 max-w-sm px-4">
      <h1 className="mb-2 text-center text-2xl font-semibold">
        Two-factor verification
      </h1>
      <p className="mb-6 text-center text-sm text-slate-600">
        Enter the 6-digit code from your authenticator app, or a recovery code.
      </p>
      <Card>
        <ActionForm action={verifyTwoFactorLoginAction} submitLabel="Verify">
          <input
            type="hidden"
            name="next"
            value={(await searchParams).next ?? ""}
          />
          <Input
            label="Code"
            name="code"
            inputMode="text"
            autoComplete="one-time-code"
            autoFocus
            required
          />
        </ActionForm>
      </Card>
    </main>
  );
}
