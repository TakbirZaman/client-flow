// src/lib/pagination.ts
import { z } from "zod";
import type { Page } from "@/types";

export const pageQuerySchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
export type PageQuery = z.infer<typeof pageQuerySchema>;

/** Fetch limit+1 rows, trim, and derive the next cursor. */
export function toPage<T extends { id: string }>(
  rows: T[],
  limit: number,
): Page<T> {
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  return {
    items,
    nextCursor: hasMore ? (items[items.length - 1]?.id ?? null) : null,
  };
}

export function cursorArgs(
  cursor: string | undefined,
  limit: number,
): {
  take: number;
  skip?: number;
  cursor?: { id: string };
} {
  return cursor
    ? { take: limit + 1, skip: 1, cursor: { id: cursor } }
    : { take: limit + 1 };
}
