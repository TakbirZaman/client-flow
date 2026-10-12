// tests/unit/pagination.test.ts
import { describe, expect, it } from "vitest";
import { cursorArgs, toPage } from "@/lib/pagination";

describe("cursor pagination", () => {
  it("returns a next cursor only when more rows exist", () => {
    const rows = [{ id: "a" }, { id: "b" }, { id: "c" }];
    expect(toPage(rows, 2)).toEqual({
      items: [{ id: "a" }, { id: "b" }],
      nextCursor: "b",
    });
    expect(toPage(rows.slice(0, 2), 2).nextCursor).toBeNull();
  });
  it("skips the cursor row itself", () => {
    expect(cursorArgs("x", 10)).toEqual({
      take: 11,
      skip: 1,
      cursor: { id: "x" },
    });
    expect(cursorArgs(undefined, 10)).toEqual({ take: 11 });
  });
});
