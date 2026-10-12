// tests/unit/permissions.test.ts
import { describe, expect, it } from "vitest";
import { can } from "@/lib/permissions";

describe("role matrix", () => {
  it("lets finance manage invoices but not projects", () => {
    expect(can("FINANCE", "invoice:write")).toBe(true);
    expect(can("FINANCE", "project:write")).toBe(false);
  });
  it("keeps members away from invoices", () => {
    expect(can("MEMBER", "invoice:read")).toBe(false);
    expect(can("MEMBER", "time:write")).toBe(true);
  });
  it("gives owners everything", () => {
    for (const a of [
      "client:write",
      "project:write",
      "invoice:write",
      "time:write",
    ] as const) {
      expect(can("OWNER", a)).toBe(true);
    }
  });
});
