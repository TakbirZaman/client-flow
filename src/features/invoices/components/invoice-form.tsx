// src/features/invoices/components/invoice-form.tsx
"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button, Input, Select } from "@/components/ui";
import { createInvoiceAction } from "@/features/invoices/actions";
import { computeTotals, formatMoney } from "@/lib/money";

interface ClientOption {
  id: string;
  name: string;
  currency: string;
}

interface Row {
  description: string;
  quantity: string;
  price: string;
  taxPct: string;
}

const emptyRow = (): Row => ({
  description: "",
  quantity: "1",
  price: "",
  taxPct: "0",
});

export function InvoiceForm({
  clients,
}: {
  clients: ClientOption[];
}): JSX.Element {
  const router = useRouter();
  const [clientId, setClientId] = useState(clients[0]?.id ?? "");
  const [dueDate, setDueDate] = useState(() =>
    new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10),
  );
  const [notes, setNotes] = useState("");
  const [rows, setRows] = useState<Row[]>([emptyRow()]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  // One key per form mount: a double-click or retry can never create two invoices.
  const [idempotencyKey] = useState(() => crypto.randomUUID());

  const currency = clients.find((c) => c.id === clientId)?.currency ?? "USD";
  const items = rows.map((r) => ({
    description: r.description,
    quantity: Number(r.quantity) || 0,
    unitPriceCents: Math.round((Number(r.price) || 0) * 100),
    taxRateBps: Math.round((Number(r.taxPct) || 0) * 100),
  }));
  const totals = computeTotals(items);

  const update = (index: number, patch: Partial<Row>): void =>
    setRows((prev) =>
      prev.map((r, i) => (i === index ? { ...r, ...patch } : r)),
    );

  const submit = (): void => {
    setError(null);
    startTransition(async () => {
      const result = await createInvoiceAction(
        { clientId, dueDate, notes: notes || undefined, items },
        idempotencyKey,
      );
      if (result?.ok && result.id) router.push(`/invoices/${result.id}`);
      else
        setError(
          result && !result.ok ? result.message : "Could not create invoice",
        );
    });
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Select
          label="Client"
          value={clientId}
          onChange={(e) => setClientId(e.target.value)}
        >
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
        <Input
          label="Due date"
          type="date"
          value={dueDate}
          onChange={(e) => setDueDate(e.target.value)}
        />
      </div>

      <div className="space-y-2">
        {rows.map((row, i) => (
          <div key={i} className="grid grid-cols-12 items-end gap-2">
            <div className="col-span-5">
              <Input
                label={i === 0 ? "Description" : undefined}
                value={row.description}
                onChange={(e) => update(i, { description: e.target.value })}
              />
            </div>
            <div className="col-span-2">
              <Input
                label={i === 0 ? "Qty" : undefined}
                type="number"
                min={0}
                step="0.25"
                value={row.quantity}
                onChange={(e) => update(i, { quantity: e.target.value })}
              />
            </div>
            <div className="col-span-2">
              <Input
                label={i === 0 ? "Unit price" : undefined}
                type="number"
                min={0}
                step="0.01"
                value={row.price}
                onChange={(e) => update(i, { price: e.target.value })}
              />
            </div>
            <div className="col-span-2">
              <Input
                label={i === 0 ? "Tax %" : undefined}
                type="number"
                min={0}
                max={100}
                step="0.01"
                value={row.taxPct}
                onChange={(e) => update(i, { taxPct: e.target.value })}
              />
            </div>
            <Button
              variant="danger"
              type="button"
              disabled={rows.length === 1}
              onClick={() => setRows((p) => p.filter((_, idx) => idx !== i))}
            >
              ✕
            </Button>
          </div>
        ))}
        <Button
          variant="secondary"
          type="button"
          onClick={() => setRows((p) => [...p, emptyRow()])}
        >
          + Add line
        </Button>
      </div>

      <Input
        label="Notes (optional)"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
      />

      <div className="flex items-center justify-between border-t border-slate-200 pt-4">
        <div className="text-sm text-slate-600">
          <p>Subtotal {formatMoney(totals.subtotalCents, currency)}</p>
          <p>Tax {formatMoney(totals.taxCents, currency)}</p>
          <p className="text-base font-semibold text-slate-900">
            Total {formatMoney(totals.totalCents, currency)}
          </p>
        </div>
        <Button type="button" onClick={submit} disabled={pending || !clientId}>
          {pending ? "Creating…" : "Create invoice"}
        </Button>
      </div>
      {error ? (
        <p
          role="alert"
          className="rounded-md bg-red-50 p-2 text-sm text-red-700"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}
