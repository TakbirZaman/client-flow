// src/lib/permissions.ts
import type { Role } from "@prisma/client";
import type { WorkspaceContext } from "@/types";
import { forbidden } from "@/lib/errors";

export type Action =
  | "client:read"
  | "client:write"
  | "project:read"
  | "project:write"
  | "time:write"
  | "invoice:read"
  | "invoice:write"
  | "proposal:read"
  | "proposal:write"
  | "automation:manage"
  | "ai:use";

const ALL: Role[] = ["OWNER", "ADMIN", "MEMBER", "FINANCE"];
const MANAGERS: Role[] = ["OWNER", "ADMIN"];

const matrix: Record<Action, Role[]> = {
  "client:read": ALL,
  "client:write": [...MANAGERS, "MEMBER"],
  "project:read": ALL,
  "project:write": [...MANAGERS, "MEMBER"],
  "time:write": [...MANAGERS, "MEMBER"],
  "invoice:read": [...MANAGERS, "FINANCE"],
  "invoice:write": [...MANAGERS, "FINANCE"],
  "proposal:read": ALL,
  "proposal:write": [...MANAGERS, "MEMBER"],
  "automation:manage": MANAGERS,
  "ai:use": [...MANAGERS, "MEMBER"],
};

export function can(role: Role, action: Action): boolean {
  return matrix[action].includes(role);
}

export function assertCan(ctx: WorkspaceContext, action: Action): void {
  if (!can(ctx.role, action)) throw forbidden();
}
