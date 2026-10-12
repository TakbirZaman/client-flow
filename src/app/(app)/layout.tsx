// src/app/(app)/layout.tsx
import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@/components/ui";
import { logoutAction } from "@/features/auth/actions";
import { switchWorkspaceAction } from "@/features/team/actions";
import { listMyWorkspaces } from "@/features/team/service";
import { TimerWidget } from "@/features/time/components/timer-widget";
import { can } from "@/lib/permissions";
import { requireContextOrRedirect } from "@/lib/session";

export default async function AppLayout({
  children,
}: {
  children: ReactNode;
}): Promise<JSX.Element> {
  const ctx = await requireContextOrRedirect();
  const workspaces = await listMyWorkspaces(ctx.userId);
  const current = workspaces.find((w) => w.id === ctx.workspaceId);
  const links = [
    {
      href: "/analytics",
      label: "Analytics",
      show: ["OWNER", "ADMIN"].includes(ctx.role),
    },
    { href: "/files", label: "Files", show: true },
    { href: "/templates", label: "Templates", show: true },
    {
      href: "/settings/integrations",
      label: "Integrations",
      show: ["OWNER", "ADMIN"].includes(ctx.role),
    },
    {
      href: "/settings/webhooks",
      label: "Webhooks",
      show: ["OWNER", "ADMIN"].includes(ctx.role),
    },
    {
      href: "/settings/portal",
      label: "Portal brand",
      show: ["OWNER", "ADMIN"].includes(ctx.role),
    },
    {
      href: "/settings/ownership",
      label: "Ownership",
      show: ctx.role === "OWNER",
    },
    {
      href: "/settings/compliance",
      label: "Audit",
      show: ["OWNER", "ADMIN"].includes(ctx.role),
    },
    { href: "/dashboard", label: "Dashboard", show: true },
    { href: "/clients", label: "Clients", show: can(ctx.role, "client:read") },
    {
      href: "/projects",
      label: "Projects",
      show: can(ctx.role, "project:read"),
    },
    {
      href: "/proposals",
      label: "Proposals",
      show: can(ctx.role, "proposal:read"),
    },
    {
      href: "/invoices",
      label: "Invoices",
      show: can(ctx.role, "invoice:read"),
    },
    {
      href: "/automations",
      label: "Automations",
      show: can(ctx.role, "automation:manage"),
    },
    {
      href: "/settings/team",
      label: "Team",
      show: ctx.role === "OWNER" || ctx.role === "ADMIN",
    },
    { href: "/settings/security", label: "Security", show: true },
    {
      href: "/settings/workspace",
      label: "Settings",
      show: ctx.role === "OWNER" || ctx.role === "ADMIN",
    },
    {
      href: "/settings/payments",
      label: "Payments",
      show: ctx.role === "OWNER" || ctx.role === "ADMIN",
    },
    {
      href: "/settings/api-keys",
      label: "API keys",
      show: ctx.role === "OWNER" || ctx.role === "ADMIN",
    },
  ];
  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3">
          <nav className="flex flex-wrap items-center gap-3 text-sm">
            <span className="font-semibold text-brand-600">ClientFlow</span>
            {links
              .filter((l) => l.show)
              .map((l) => (
                <Link
                  key={l.href}
                  href={l.href}
                  className="text-slate-600 hover:text-slate-900"
                >
                  {l.label}
                </Link>
              ))}
          </nav>
          <div className="flex items-center gap-3">
            <TimerWidget />
            {workspaces.length > 1 ? (
              <details className="relative text-sm">
                <summary className="cursor-pointer rounded-md px-2 py-1 ring-1 ring-slate-300">
                  {current?.name ?? "Workspace"} ▾
                </summary>
                <ul className="absolute right-0 z-10 mt-1 w-48 rounded-md border border-slate-200 bg-white p-1 shadow">
                  {workspaces.map((w) => (
                    <li key={w.id}>
                      <form action={switchWorkspaceAction}>
                        <input type="hidden" name="workspaceId" value={w.id} />
                        <button
                          type="submit"
                          className="w-full rounded px-2 py-1 text-left hover:bg-slate-50"
                        >
                          {w.name}
                        </button>
                      </form>
                    </li>
                  ))}
                </ul>
              </details>
            ) : (
              <span className="text-sm text-slate-500">{current?.name}</span>
            )}
            <form action={logoutAction}>
              <Button variant="secondary" type="submit">
                Sign out
              </Button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
    </div>
  );
}
