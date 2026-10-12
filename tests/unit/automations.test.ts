// tests/unit/automations.test.ts
import { describe, expect, it } from "vitest";
import { createAutomationSchema } from "@/features/automations/schemas";
import {
  evaluateConditions,
  renderBodyHtml,
  renderSubject,
} from "@/features/automations/template";

describe("evaluateConditions", () => {
  const payload = { totalCents: 50_000, client_name: "Acme" };
  it("passes with no conditions", () =>
    expect(evaluateConditions([], payload)).toBe(true));
  it("applies comparison operators", () => {
    expect(
      evaluateConditions(
        [{ field: "totalCents", op: "gte", value: 50_000 }],
        payload,
      ),
    ).toBe(true);
    expect(
      evaluateConditions(
        [{ field: "totalCents", op: "gt", value: 50_000 }],
        payload,
      ),
    ).toBe(false);
    expect(
      evaluateConditions(
        [{ field: "totalCents", op: "lt", value: 60_000 }],
        payload,
      ),
    ).toBe(true);
  });
  it("requires every condition (AND)", () => {
    expect(
      evaluateConditions(
        [
          { field: "totalCents", op: "gte", value: 10_000 },
          { field: "totalCents", op: "lte", value: 20_000 },
        ],
        payload,
      ),
    ).toBe(false);
  });
  it("fails closed when the field is missing", () => {
    expect(
      evaluateConditions([{ field: "totalCents", op: "gte", value: 0 }], {
        client_name: "x",
      }),
    ).toBe(false);
  });
});

describe("templates", () => {
  it("substitutes variables and blanks unknown ones", () => {
    expect(
      renderSubject("Invoice {{invoice_number}} {{nope}}", {
        invoice_number: "INV-0001",
      }),
    ).toBe("Invoice INV-0001");
  });
  it("strips newlines from subjects (header injection)", () => {
    expect(
      renderSubject("Hi {{client_name}}", {
        client_name: "A\r\nBcc: evil@x.co",
      }),
    ).not.toMatch(/[\r\n]/);
  });
  it("escapes HTML in both the template and the variables", () => {
    const html = renderBodyHtml(
      "Hello {{client_name}} <script>alert(1)</script>",
      { client_name: "<img src=x onerror=1>" },
    );
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img");
  });
  it("turns blank lines into paragraphs", () => {
    expect(renderBodyHtml("a\n\nb", {})).toBe("<p>a</p><p>b</p>");
  });
});

describe("createAutomationSchema", () => {
  it("only allows CLIENT or TEAM recipients", () => {
    const base = {
      name: "x",
      trigger: "INVOICE_PAID",
      actions: [{ type: "SEND_EMAIL", subject: "s", body: "b" }],
    };
    expect(
      createAutomationSchema.safeParse({
        ...base,
        actions: [{ ...base.actions[0], to: "CLIENT" }],
      }).success,
    ).toBe(true);
    expect(
      createAutomationSchema.safeParse({
        ...base,
        actions: [{ ...base.actions[0], to: "victim@example.com" }],
      }).success,
    ).toBe(false);
  });
});
