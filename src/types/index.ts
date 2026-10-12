// src/types/index.ts
import type { Role } from "@prisma/client";

export interface WorkspaceContext {
  workspaceId: string;
  userId: string;
  role: Role;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export type ActionState =
  | { ok: true; message?: string; id?: string }
  | {
      ok: false;
      message: string;
      fieldErrors?: Record<string, string[] | undefined>;
    }
  | null;
