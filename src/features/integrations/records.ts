import { z } from "zod";
import type { Provider } from "./providers";
export interface ProviderRecord {
  id: string;
  title: string;
  detail: string;
  status: string;
}
const obj = (v: unknown): Record<string, unknown> =>
  z.record(z.string(), z.unknown()).safeParse(v).data ?? {};
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const text = (v: unknown): string =>
  typeof v === "string" || typeof v === "number" ? String(v) : "";
export function providerRecords(
  provider: Provider,
  value: unknown,
): ProviderRecord[] {
  const root = obj(value);
  if (root.ok === false)
    throw new Error(
      "Provider rejected the request. Check the granted permissions.",
    );
  if (provider === "google")
    return list(root.items).map((v) => {
      const r = obj(v),
        start = obj(r.start);
      return {
        id: text(r.id),
        title: text(r.summary) || "Untitled event",
        detail: text(start.dateTime) || text(start.date),
        status: text(r.status),
      };
    });
  if (provider === "slack")
    return list(root.channels).map((v) => {
      const r = obj(v);
      return {
        id: text(r.id),
        title: `#${text(r.name)}`,
        detail: text(obj(r.purpose).value),
        status: r.is_member ? "Joined" : "Not joined",
      };
    });
  if (provider === "calendly")
    return list(root.collection).map((v) => {
      const r = obj(v);
      return {
        id: text(r.uri),
        title: text(r.name),
        detail: text(r.start_time),
        status: text(r.status),
      };
    });
  if (provider === "quickbooks")
    return list(obj(root.QueryResponse).Invoice).map((v) => {
      const r = obj(v);
      return {
        id: text(r.Id),
        title: `Invoice ${text(r.DocNumber)}`,
        detail: `${text(r.TotalAmt)} ${text(obj(r.CurrencyRef).value)} · ${text(obj(r.CustomerRef).name)}`,
        status: `Balance ${text(r.Balance)}`,
      };
    });
  if (Array.isArray(value))
    return value.map((v) => {
      const r = obj(v);
      return {
        id: text(r.tenantId),
        title: text(r.tenantName),
        detail: "Authorized organisation",
        status: "Select this tenant ID",
      };
    });
  return list(root.Invoices).map((v) => {
    const r = obj(v);
    return {
      id: text(r.InvoiceID),
      title: `Invoice ${text(r.InvoiceNumber)}`,
      detail: `${text(r.Total)} ${text(r.CurrencyCode)} · ${text(obj(r.Contact).Name)}`,
      status: text(r.Status),
    };
  });
}
