// src/app/invite/[token]/page.tsx
import Link from "next/link";
import { headers } from "next/headers";
import { ActionForm } from "@/components/action-form";
import { Button, Card, Empty, Input } from "@/components/ui";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import {
  acceptExistingUserAction,
  acceptNewUserAction,
} from "@/features/team/actions";
import { resolveInvitation } from "@/features/team/service";

export const dynamic = "force-dynamic";

export default async function InvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<JSX.Element> {
  const ip =
    (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown";
  const limit = await rateLimit(`invite-view:${ip}`, 30, 60);
  const invite = limit.ok
    ? await resolveInvitation((await params).token)
    : null;

  if (!invite) {
    return (
      <main className="mx-auto mt-24 max-w-md px-4">
        <Card>
          <Empty>
            {limit.ok
              ? "This invitation is invalid or has expired. Ask for a new one."
              : "Too many attempts. Try again in a minute."}
          </Empty>
        </Card>
      </main>
    );
  }

  const session = await auth();
  const me = session?.user?.id
    ? await prisma.user.findUnique({
        where: { id: session.user.id },
        select: { email: true },
      })
    : null;
  const accountExists = me
    ? true
    : Boolean(
        await prisma.user.findUnique({
          where: { email: invite.email },
          select: { id: true },
        }),
      );
  const nextParam = encodeURIComponent(`/invite/${(await params).token}`);

  return (
    <main className="mx-auto mt-20 max-w-sm px-4">
      <h1 className="mb-1 text-center text-2xl font-semibold">
        Join {invite.workspaceName}
      </h1>
      <p className="mb-6 text-center text-sm text-slate-600">
        You were invited as {invite.role.toLowerCase()} using{" "}
        <span className="font-medium">{invite.email}</span>.
      </p>
      <Card>
        {me ? (
          me.email.toLowerCase() === invite.email.toLowerCase() ? (
            <form action={acceptExistingUserAction}>
              <input type="hidden" name="token" value={(await params).token} />
              <Button type="submit" className="w-full">
                Join {invite.workspaceName}
              </Button>
            </form>
          ) : (
            <p className="text-sm text-slate-600">
              You are signed in as {me.email}, but this invitation is for{" "}
              {invite.email}. Sign out and open the link again with the right
              account.
            </p>
          )
        ) : accountExists ? (
          <p className="text-sm text-slate-600">
            You already have a ClientFlow account.{" "}
            <Link
              href={`/login?next=${nextParam}`}
              className="font-medium text-brand-600"
            >
              Sign in to accept
            </Link>
            .
          </p>
        ) : (
          <ActionForm
            action={acceptNewUserAction}
            submitLabel="Create account and join"
          >
            <input type="hidden" name="token" value={(await params).token} />
            <Input label="Email" value={invite.email} readOnly />
            <Input label="Your name" name="name" autoComplete="name" required />
            <Input
              label="Password"
              name="password"
              type="password"
              autoComplete="new-password"
              minLength={10}
              required
            />
          </ActionForm>
        )}
      </Card>
    </main>
  );
}
