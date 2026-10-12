// src/app/(auth)/signup/page.tsx
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { Card, Input } from "@/components/ui";
import { signupAction } from "@/features/auth/actions";

export default function SignupPage(): JSX.Element {
  return (
    <main className="mx-auto mt-20 max-w-sm px-4">
      <h1 className="mb-6 text-center text-2xl font-semibold">
        Create your workspace
      </h1>
      <Card>
        <ActionForm action={signupAction} submitLabel="Create account">
          <Input label="Your name" name="name" autoComplete="name" required />
          <Input
            label="Workspace name"
            name="workspaceName"
            placeholder="Acme Studio"
            required
          />
          <Input
            label="Email"
            name="email"
            type="email"
            autoComplete="email"
            required
          />
          <Input
            label="Password"
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={10}
            required
          />
        </ActionForm>
      </Card>
      <p className="mt-4 text-center text-sm text-slate-600">
        Already have an account?{" "}
        <Link href="/login" className="font-medium text-brand-600">
          Sign in
        </Link>
      </p>
    </main>
  );
}
