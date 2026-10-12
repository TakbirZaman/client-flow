// src/features/projects/service.ts
import type { Priority, ProjectStatus, TaskStatus } from "@prisma/client";
import { withTenant } from "@/lib/db";
import { assertCan } from "@/lib/permissions";
import { audit } from "@/lib/audit";
import { notFound } from "@/lib/errors";
import { cursorArgs, toPage, type PageQuery } from "@/lib/pagination";
import type {
  CreateProjectInput,
  CreateTaskInput,
  SetTaskStatusInput,
} from "@/features/projects/schemas";
import type { Page, WorkspaceContext } from "@/types";

export interface ProjectListItem {
  id: string;
  name: string;
  status: ProjectStatus;
  clientName: string;
  taskCount: number;
  dueDate: Date | null;
}

export interface TaskDto {
  id: string;
  title: string;
  status: TaskStatus;
  priority: Priority;
  trackedSec: number;
}

export interface ProjectDetail {
  id: string;
  name: string;
  status: ProjectStatus;
  budgetCents: number | null;
  clientName: string;
  tasks: TaskDto[];
}

export async function listProjects(
  ctx: WorkspaceContext,
  query: PageQuery,
): Promise<Page<ProjectListItem>> {
  assertCan(ctx, "project:read");
  return withTenant(ctx, async (tx) => {
    // One query with include + _count: no N+1.
    const rows = await tx.project.findMany({
      where: { workspaceId: ctx.workspaceId, deletedAt: null },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      include: {
        client: { select: { name: true } },
        _count: { select: { tasks: true } },
      },
      ...cursorArgs(query.cursor, query.limit),
    });
    const page = toPage(rows, query.limit);
    return {
      nextCursor: page.nextCursor,
      items: page.items.map((p) => ({
        id: p.id,
        name: p.name,
        status: p.status,
        clientName: p.client.name,
        taskCount: p._count.tasks,
        dueDate: p.dueDate,
      })),
    };
  });
}

export async function createProject(
  ctx: WorkspaceContext,
  input: CreateProjectInput,
): Promise<{ id: string }> {
  assertCan(ctx, "project:write");
  return withTenant(ctx, async (tx) => {
    const client = await tx.client.findFirst({
      where: {
        id: input.clientId,
        workspaceId: ctx.workspaceId,
        deletedAt: null,
      },
      select: { id: true },
    });
    if (!client) throw notFound("Client");
    const project = await tx.project.create({
      data: {
        workspaceId: ctx.workspaceId,
        clientId: client.id,
        name: input.name,
        budgetCents: input.budgetCents,
        dueDate: input.dueDate,
      },
    });
    await audit(tx, ctx, "project.create", "Project", project.id);
    return { id: project.id };
  });
}

export async function getProject(
  ctx: WorkspaceContext,
  id: string,
): Promise<ProjectDetail> {
  assertCan(ctx, "project:read");
  return withTenant(ctx, async (tx) => {
    const project = await tx.project.findFirst({
      where: { id, workspaceId: ctx.workspaceId, deletedAt: null },
      include: {
        client: { select: { name: true } },
        tasks: { orderBy: { createdAt: "asc" } },
      },
    });
    if (!project) throw notFound("Project");

    // Aggregate tracked time for all tasks in one grouped query.
    const grouped = await tx.timeEntry.groupBy({
      by: ["taskId"],
      where: {
        workspaceId: ctx.workspaceId,
        taskId: { in: project.tasks.map((t) => t.id) },
      },
      _sum: { durationSec: true },
    });
    const tracked = new Map(
      grouped.map((g) => [g.taskId, g._sum.durationSec ?? 0]),
    );

    return {
      id: project.id,
      name: project.name,
      status: project.status,
      budgetCents: project.budgetCents,
      clientName: project.client.name,
      tasks: project.tasks.map((t) => ({
        id: t.id,
        title: t.title,
        status: t.status,
        priority: t.priority,
        trackedSec: tracked.get(t.id) ?? 0,
      })),
    };
  });
}

export async function createTask(
  ctx: WorkspaceContext,
  input: CreateTaskInput,
): Promise<{ id: string }> {
  assertCan(ctx, "project:write");
  return withTenant(ctx, async (tx) => {
    const project = await tx.project.findFirst({
      where: {
        id: input.projectId,
        workspaceId: ctx.workspaceId,
        deletedAt: null,
      },
      select: { id: true },
    });
    if (!project) throw notFound("Project");
    const task = await tx.task.create({
      data: {
        workspaceId: ctx.workspaceId,
        projectId: project.id,
        title: input.title,
        priority: input.priority,
      },
    });
    await audit(tx, ctx, "task.create", "Task", task.id);
    return { id: task.id };
  });
}

export async function setTaskStatus(
  ctx: WorkspaceContext,
  input: SetTaskStatusInput,
): Promise<void> {
  assertCan(ctx, "project:write");
  await withTenant(ctx, async (tx) => {
    const { count } = await tx.task.updateMany({
      where: { id: input.taskId, workspaceId: ctx.workspaceId },
      data: { status: input.status },
    });
    if (count === 0) throw notFound("Task");
    await audit(tx, ctx, "task.status", "Task", input.taskId, {
      status: input.status,
    });
  });
}
