import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { prisma, withTenant } from "@/lib/db";
import {
  issueMobileSession,
  resolveMobileSession,
} from "@/features/mobile/service";
import {
  POST as switchWorkspace,
  GET as workspaces,
} from "@/app/api/mobile/workspaces/route";
import { POST as createClient } from "@/app/api/v1/clients/route";
import { POST as createProject } from "@/app/api/v1/projects/route";
import { POST as createTask } from "@/app/api/v1/projects/[id]/tasks/route";
import { PATCH as updateTask } from "@/app/api/v1/tasks/[id]/route";
import { POST as logTime } from "@/app/api/v1/time/route";
const params = { params: Promise.resolve({}) };
function req(token: string, body?: unknown, method = "POST") {
  return new NextRequest("http://localhost/api/mobile", {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
describe.skipIf(!process.env.DATABASE_URL || !process.env.REDIS_URL)(
  "mobile write API",
  () => {
    it("creates daily work, enforces tenant and role boundaries, and rotates workspace sessions", async () => {
      const id = Date.now();
      const user = await prisma.user.create({
        data: { email: `mobile-${id}@example.test` },
      });
      const a = await prisma.workspace.create({
        data: {
          name: "Mobile A",
          slug: `mobile-a-${id}`,
          memberships: { create: { userId: user.id, role: "OWNER" } },
        },
      });
      const b = await prisma.workspace.create({
        data: {
          name: "Mobile B",
          slug: `mobile-b-${id}`,
          memberships: { create: { userId: user.id, role: "FINANCE" } },
        },
      });
      const token = (await issueMobileSession(user.id, a.id))!;
      const client = await createClient(
        req(token, {
          name: "From mobile",
          billingEmail: "client@example.test",
        }),
        params,
      );
      expect(client.status).toBe(201);
      const clientId = (await client.json()).id;
      const project = await createProject(
        req(token, { clientId, name: "Mobile project" }),
        params,
      );
      expect(project.status).toBe(201);
      const projectId = (await project.json()).id;
      const task = await createTask(req(token, { title: "Mobile task" }), {
        params: Promise.resolve({ id: projectId }),
      });
      expect(task.status).toBe(201);
      const taskId = (await task.json()).id;
      expect(
        (
          await updateTask(req(token, { status: "DONE" }, "PATCH"), {
            params: Promise.resolve({ id: taskId }),
          })
        ).status,
      ).toBe(200);
      expect(
        (
          await logTime(
            req(token, {
              taskId,
              startedAt: new Date().toISOString(),
              durationSec: 3600,
            }),
            params,
          )
        ).status,
      ).toBe(201);
      expect((await workspaces(req(token, undefined, "GET"))).status).toBe(200);
      expect(
        (await switchWorkspace(req(token, { workspaceId: "not-a-member" })))
          .status,
      ).toBe(403);
      expect(await resolveMobileSession(token)).not.toBeNull();
      const switched = await switchWorkspace(req(token, { workspaceId: b.id }));
      expect(switched.status).toBe(200);
      const newToken = (await switched.json()).token;
      expect(await resolveMobileSession(token)).toBeNull();
      expect(await resolveMobileSession(newToken)).toMatchObject({
        workspaceId: b.id,
        role: "FINANCE",
      });
      expect(
        (
          await logTime(
            req(newToken, {
              taskId,
              startedAt: new Date().toISOString(),
              durationSec: 3600,
            }),
            params,
          )
        ).status,
      ).toBe(403);
      await prisma.membership.update({
        where: { userId_workspaceId: { userId: user.id, workspaceId: b.id } },
        data: { role: "MEMBER" },
      });
      expect(
        (
          await updateTask(req(newToken, { status: "TODO" }, "PATCH"), {
            params: Promise.resolve({ id: taskId }),
          })
        ).status,
      ).toBe(404);
      expect(
        (
          await logTime(
            req(newToken, {
              taskId,
              startedAt: new Date().toISOString(),
              durationSec: 3600,
            }),
            params,
          )
        ).status,
      ).toBe(404);
      const ctx = {
        userId: user.id,
        workspaceId: a.id,
        role: "OWNER" as const,
      };
      expect(
        (
          await withTenant(ctx, (tx) =>
            tx.task.findUniqueOrThrow({ where: { id: taskId } }),
          )
        ).status,
      ).toBe("DONE");
    });
  },
);
