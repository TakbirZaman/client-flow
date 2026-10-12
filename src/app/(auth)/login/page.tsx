// src/app/(auth)/login/page.tsx
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { Card, Input } from "@/components/ui";
import { loginAction } from "@/features/auth/actions";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}): Promise<JSX.Element> {
  return (
    <main className="mx-auto mt-24 max-w-sm px-4">
      <h1 className="mb-6 text-center text-2xl font-semibold">
        Sign in to ClientFlow
      </h1>
      <Card>
        <ActionForm action={loginAction} submitLabel="Sign in">
          <input
            type="hidden"
            name="next"
            value={(await searchParams).next ?? ""}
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
            autoComplete="current-password"
            required
          />
        </ActionForm>
      </Card>
      <p className="mt-4 text-center text-sm text-slate-600">
        New here?{" "}
        <Link href="/signup" className="font-medium text-brand-600">
          Create a workspace
        </Link>
      </p>
    </main>
  );
}
