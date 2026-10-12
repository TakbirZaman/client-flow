// src/features/automations/template.ts
import type { Condition } from "@/features/automations/schemas";
import type { EventValue } from "@/lib/queue";

export function evaluateConditions(
  conditions: Condition[],
  payload: Record<string, EventValue>,
): boolean {
  return conditions.every((c) => {
    const actual = payload[c.field];
    if (typeof actual !== "number") return false;
    switch (c.op) {
      case "gt":
        return actual > c.value;
      case "gte":
        return actual >= c.value;
      case "lt":
        return actual < c.value;
      case "lte":
        return actual <= c.value;
      case "eq":
        return actual === c.value;
    }
  });
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const PLACEHOLDER = /\{\{\s*([a-z_]+)\s*\}\}/g;

/** Plain-text rendering (email subjects). Newlines are stripped to prevent header injection. */
export function renderSubject(
  template: string,
  vars: Record<string, EventValue>,
): string {
  return template
    .replace(PLACEHOLDER, (_m, key: string) => String(vars[key] ?? ""))
    .replace(/[\r\n]+/g, " ")
    .trim();
}

/** HTML rendering. Both the author's text and every variable are escaped, so nothing can inject markup. */
export function renderBodyHtml(
  template: string,
  vars: Record<string, EventValue>,
): string {
  const body = escapeHtml(template).replace(PLACEHOLDER, (_m, key: string) =>
    escapeHtml(String(vars[key] ?? "")),
  );
  return body
    .split(/\n{2,}/)
    .map((p) => `<p>${p.replace(/\n/g, "<br>")}</p>`)
    .join("");
}
