// src/features/proposals/components/proposal-form.tsx
"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button, Input, Select, Textarea } from "@/components/ui";
import { draftProposalAction } from "@/features/ai/actions";
import { createProposalAction } from "@/features/proposals/actions";
import { computeTotals, formatMoney } from "@/lib/money";

interface ClientOption {
  id: string;
  name: string;
  currency: string;
}

interface Section {
  heading: string;
  body: string;
}

interface Row {
  description: string;
  quantity: string;
  price: string;
  taxPct: string;
}

const TEMPLATES: Record<string, Section[]> = {
  Standard: [
    {
      heading: "Overview",
      body: "A short summary of what you will deliver and why it matters to the client.",
    },
    {
      heading: "Scope of work",
      body: "List the deliverables, what is included, and what is not.",
    },
    {
      heading: "Timeline",
      body: "Key milestones and expected delivery dates.",
    },
    {
      heading: "Terms",
      body: "Payment is due within 14 days of invoice. Work begins on signature.",
    },
  ],
  Retainer: [
    {
      heading: "Engagement",
      body: "Monthly retainer covering an agreed number of hours.",
    },
    {
      heading: "Included services",
      body: "Describe what the retainer covers each month.",
    },
    {
      heading: "Terms",
      body: "Billed monthly in advance. Either party may cancel with 30 days notice.",
    },
  ],
};

export function ProposalForm({
  clients,
}: {
  clients: ClientOption[];
}): JSX.Element {
  const router = useRouter();
  const [clientId, setClientId] = useState(clients[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [sections, setSections] = useState<Section[]>(TEMPLATES.Standard ?? []);
  const [rows, setRows] = useState<Row[]>([
    { description: "", quantity: "1", price: "", taxPct: "0" },
  ]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [brief, setBrief] = useState("");
  const [services, setServices] = useState("");
  const [aiNote, setAiNote] = useState<string | null>(null);

  const currency = clients.find((c) => c.id === clientId)?.currency ?? "USD";
  const items = rows.map((r) => ({
    description: r.description,
    quantity: Number(r.quantity) || 0,
    unitPriceCents: Math.round((Number(r.price) || 0) * 100),
    taxRateBps: Math.round((Number(r.taxPct) || 0) * 100),
  }));
  const totals = computeTotals(items);

  const updateSection = (i: number, patch: Partial<Section>): void =>
    setSections((prev) =>
      prev.map((s, idx) => (idx === i ? { ...s, ...patch } : s)),
    );
  const updateRow = (i: number, patch: Partial<Row>): void =>
    setRows((prev) =>
      prev.map((r, idx) => (idx === i ? { ...r, ...patch } : r)),
    );

  const draftWithAi = (): void => {
    setAiNote(null);
    startTransition(async () => {
      const result = await draftProposalAction({ brief, services });
      if (result.ok) {
        setSections(result.sections);
        setTitle((t) => t || result.title);
        setAiNote(
          "Draft inserted. Review and edit every section before saving.",
        );
      } else {
        setAiNote(result.message);
      }
    });
  };

  const submit = (): void => {
    setError(null);
    startTransition(async () => {
      const result = await createProposalAction({
        clientId,
        title,
        sections,
        items,
      });
      if (result?.ok && result.id) router.push(`/proposals/${result.id}`);
      else
        setError(
          result && !result.ok ? result.message : "Could not create proposal",
        );
    });
  };

  return (
    <div className="space-y-6">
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
          label="Proposal title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Website redesign"
        />
      </div>

      <div className="space-y-2 rounded-lg border border-brand-100 bg-brand-50/40 p-4">
        <h3 className="text-sm font-semibold">✨ Draft with AI (optional)</h3>
        <Textarea
          label="Client brief"
          rows={3}
          value={brief}
          onChange={(e) => setBrief(e.target.value)}
          placeholder="What does the client need? Goals, constraints, timeline…"
        />
        <Input
          label="Your services (optional)"
          value={services}
          onChange={(e) => setServices(e.target.value)}
          placeholder="Branding, web design, copywriting"
        />
        <Button
          type="button"
          variant="secondary"
          onClick={draftWithAi}
          disabled={pending || brief.trim().length < 20}
        >
          {pending ? "Working…" : "Draft sections"}
        </Button>
        {aiNote ? <p className="text-xs text-slate-600">{aiNote}</p> : null}
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">Sections</h3>
          <div className="flex gap-2">
            {Object.entries(TEMPLATES).map(([name, tpl]) => (
              <Button
                key={name}
                variant="secondary"
                type="button"
                className="px-2 py-0.5 text-xs"
                onClick={() => setSections(tpl)}
              >
                {name} template
              </Button>
            ))}
          </div>
        </div>
        {sections.map((s, i) => (
          <div
            key={i}
            className="space-y-2 rounded-md border border-slate-200 p-3"
          >
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <Input
                  label="Heading"
                  value={s.heading}
                  onChange={(e) =>
                    updateSection(i, { heading: e.target.value })
                  }
                />
              </div>
              <Button
                variant="danger"
                type="button"
                disabled={sections.length === 1}
                onClick={() =>
                  setSections((p) => p.filter((_, idx) => idx !== i))
                }
              >
                ✕
              </Button>
            </div>
            <Textarea
              value={s.body}
              onChange={(e) => updateSection(i, { body: e.target.value })}
            />
          </div>
        ))}
        <Button
          variant="secondary"
          type="button"
          onClick={() => setSections((p) => [...p, { heading: "", body: "" }])}
        >
          + Add section
        </Button>
      </div>

      <div className="space-y-2">
        <h3 className="text-sm font-semibold">Fees</h3>
        {rows.map((row, i) => (
          <div key={i} className="grid grid-cols-12 items-end gap-2">
            <div className="col-span-5">
              <Input
                label={i === 0 ? "Description" : undefined}
                value={row.description}
                onChange={(e) => updateRow(i, { description: e.target.value })}
              />
            </div>
            <div className="col-span-2">
              <Input
                label={i === 0 ? "Qty" : undefined}
                type="number"
                min={0}
                step="0.25"
                value={row.quantity}
                onChange={(e) => updateRow(i, { quantity: e.target.value })}
              />
            </div>
            <div className="col-span-2">
              <Input
                label={i === 0 ? "Unit price" : undefined}
                type="number"
                min={0}
                step="0.01"
                value={row.price}
                onChange={(e) => updateRow(i, { price: e.target.value })}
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
                onChange={(e) => updateRow(i, { taxPct: e.target.value })}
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
          onClick={() =>
            setRows((p) => [
              ...p,
              { description: "", quantity: "1", price: "", taxPct: "0" },
            ])
          }
        >
          + Add line
        </Button>
      </div>

      <div className="flex items-center justify-between border-t border-slate-200 pt-4">
        <p className="text-base font-semibold">
          Total {formatMoney(totals.totalCents, currency)}
        </p>
        <Button
          type="button"
          onClick={submit}
          disabled={pending || !clientId || !title.trim()}
        >
          {pending ? "Saving…" : "Save proposal"}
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
