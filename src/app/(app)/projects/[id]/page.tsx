// src/app/(app)/projects/[id]/page.tsx
import type { TaskStatus } from "@prisma/client";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import {
  Badge,
  Button,
  Card,
  Input,
  PageHeader,
  Select,
} from "@/components/ui";
import {
  createTaskAction,
  setTaskStatusAction,
} from "@/features/projects/actions";
import { getProject, type TaskDto } from "@/features/projects/service";
import { AiDraftPanel } from "@/features/ai/components/ai-draft-panel";
import {
  draftStatusUpdateAction,
  sendStatusUpdateAction,
} from "@/features/ai/actions";
import { StartTimerButton } from "@/features/time/components/start-timer-button";
import { AppError } from "@/lib/errors";
import { can } from "@/lib/permissions";
import { requireContextOrRedirect } from "@/lib/session";

const COLUMNS: { status: TaskStatus; label: string }[] = [
  { status: "TODO", label: "To do" },
  { status: "IN_PROGRESS", label: "In progress" },
  { status: "DONE", label: "Done" },
];

function TaskCard({
  task,
  projectId,
  canWrite,
}: {
  task: TaskDto;
  projectId: string;
  canWrite: boolean;
}): JSX.Element {
  return (
    <li className="rounded-md border border-slate-200 bg-white p-3 text-sm shadow-sm">
      <p className="font-medium">{task.title}</p>
      <div className="mt-1 flex items-center gap-2 text-xs text-slate-500">
        <Badge value={task.priority} />
        <span>{(task.trackedSec / 3600).toFixed(1)}h tracked</span>
      </div>
      {canWrite ? (
        <div className="mt-2 flex flex-wrap gap-1">
          {COLUMNS.filter((c) => c.status !== task.status).map((c) => (
            <form key={c.status} action={setTaskStatusAction}>
              <input type="hidden" name="taskId" value={task.id} />
              <input type="hidden" name="projectId" value={projectId} />
              <input type="hidden" name="status" value={c.status} />
              <Button
                variant="secondary"
                type="submit"
                className="px-2 py-0.5 text-xs"
              >
                → {c.label}
              </Button>
            </form>
          ))}
          <StartTimerButton taskId={task.id} title={task.title} />
        </div>
      ) : null}
    </li>
  );
}

export default async function ProjectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<JSX.Element> {
  const ctx = await requireContextOrRedirect();
  const project = await getProject(ctx, (await params).id).catch(
    (error: unknown) => {
      if (error instanceof AppError && error.code === "NOT_FOUND") notFound();
      throw error;
    },
  );
  const canWrite = can(ctx.role, "project:write");
  return (
    <>
      <PageHeader title={project.name}>
        <p className="text-sm text-slate-500">{project.clientName}</p>
      </PageHeader>
      {canWrite ? (
        <Card title="Add task" className="mb-6">
          <ActionForm
            action={createTaskAction}
            submitLabel="Add task"
            resetOnSuccess
            className="flex flex-wrap items-end gap-3 space-y-0"
          >
            <input type="hidden" name="projectId" value={project.id} />
            <div className="min-w-[240px] flex-1">
              <Input label="Title" name="title" required />
            </div>
            <Select label="Priority" name="priority" defaultValue="MEDIUM">
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
              <option value="URGENT">Urgent</option>
            </Select>
          </ActionForm>
        </Card>
      ) : null}
      {canWrite ? (
        <div className="mb-6">
          <AiDraftPanel
            title="Client status update"
            hint="Drafts a friendly update from recent tasks and hours. Nothing is sent until you approve it."
            generate={draftStatusUpdateAction.bind(null, project.id)}
            send={sendStatusUpdateAction.bind(null, project.id)}
            sendLabel="Send to client"
          />
        </div>
      ) : null}
      <div className="grid gap-4 md:grid-cols-3">
        {COLUMNS.map((col) => (
          <div key={col.status} className="rounded-lg bg-slate-100 p-3">
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
              {col.label}
            </h3>
            <ul className="space-y-2">
              {project.tasks
                .filter((t) => t.status === col.status)
                .map((t) => (
                  <TaskCard
                    key={t.id}
                    task={t}
                    projectId={project.id}
                    canWrite={canWrite}
                  />
                ))}
            </ul>
          </div>
        ))}
      </div>
    </>
  );
}
