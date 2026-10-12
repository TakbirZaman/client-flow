// src/app/(app)/projects/page.tsx
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { Badge, Card, Empty, Input, PageHeader, Select } from "@/components/ui";
import { listClients } from "@/features/clients/service";
import { createProjectAction } from "@/features/projects/actions";
import { listProjects } from "@/features/projects/service";
import { can } from "@/lib/permissions";
import { requireContextOrRedirect } from "@/lib/session";

export default async function ProjectsPage(): Promise<JSX.Element> {
  const ctx = await requireContextOrRedirect();
  const [projects, clients] = await Promise.all([
    listProjects(ctx, { limit: 50 }),
    listClients(ctx, { limit: 100 }),
  ]);
  const canWrite = can(ctx.role, "project:write");
  return (
    <>
      <PageHeader title="Projects" />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          {projects.items.length === 0 ? (
            <Empty>No projects yet.</Empty>
          ) : (
            <ul className="divide-y divide-slate-100">
              {projects.items.map((p) => (
                <li
                  key={p.id}
                  className="flex items-center justify-between py-3 text-sm"
                >
                  <div>
                    <Link
                      href={`/projects/${p.id}`}
                      className="font-medium text-brand-600 hover:underline"
                    >
                      {p.name}
                    </Link>
                    <p className="text-slate-500">
                      {p.clientName} · {p.taskCount} tasks
                    </p>
                  </div>
                  <Badge value={p.status} />
                </li>
              ))}
            </ul>
          )}
        </Card>
        {canWrite ? (
          <Card title="New project">
            {clients.items.length === 0 ? (
              <Empty>Add a client first.</Empty>
            ) : (
              <ActionForm
                action={createProjectAction}
                submitLabel="Create project"
                resetOnSuccess
              >
                <Select label="Client" name="clientId" required>
                  {clients.items.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
                <Input label="Project name" name="name" required />
                <Input
                  label="Budget (optional)"
                  name="budget"
                  type="number"
                  min={0}
                  step="0.01"
                />
                <Input label="Due date (optional)" name="dueDate" type="date" />
              </ActionForm>
            )}
          </Card>
        ) : null}
      </div>
    </>
  );
}
