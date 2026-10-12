// src/features/proposals/components/sign-form.tsx
"use client";

import { ActionForm } from "@/components/action-form";
import { Input } from "@/components/ui";
import { signProposalAction } from "@/features/proposals/actions";

export function SignForm({ token }: { token: string }): JSX.Element {
  return (
    <ActionForm action={signProposalAction} submitLabel="Sign proposal">
      <input type="hidden" name="token" value={token} />
      <Input
        label="Your full name"
        name="signerName"
        autoComplete="name"
        required
      />
      <Input
        label="Your email"
        name="signerEmail"
        type="email"
        autoComplete="email"
        required
      />
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="consent" className="mt-1" required />
        <span>
          I agree that typing my name above is my legal electronic signature on
          this document.
        </span>
      </label>
    </ActionForm>
  );
}
