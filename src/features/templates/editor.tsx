"use client";
import { useState } from "react";
import { ActionForm } from "@/components/action-form";
import { Button, Input, Textarea } from "@/components/ui";
import { templateAction } from "./actions";
export function TemplateEditor() {
  const [sections, setSections] = useState([{ heading: "Scope", body: "" }]);
  const [items, setItems] = useState([
    {
      description: "Services",
      quantity: 1,
      unitPriceCents: 10000,
      taxRateBps: 0,
    },
  ]);
  return (
    <ActionForm action={templateAction} submitLabel="Save template">
      <input type="hidden" name="op" value="save" />
      <input
        type="hidden"
        name="content"
        value={JSON.stringify({ sections, items })}
      />
      <Input label="Template title" name="title" required />
      {sections.map((s, i) => (
        <div key={i} className="space-y-2 rounded border p-3">
          <Input
            label="Section heading"
            value={s.heading}
            onChange={(e) =>
              setSections(
                sections.map((x, n) =>
                  n === i ? { ...x, heading: e.target.value } : x,
                ),
              )
            }
            required
          />
          <Textarea
            label="Section text"
            value={s.body}
            onChange={(e) =>
              setSections(
                sections.map((x, n) =>
                  n === i ? { ...x, body: e.target.value } : x,
                ),
              )
            }
            required
          />
          {sections.length > 1 && (
            <Button
              type="button"
              variant="secondary"
              onClick={() => setSections(sections.filter((_, n) => n !== i))}
            >
              Remove section
            </Button>
          )}
        </div>
      ))}
      <Button
        type="button"
        variant="secondary"
        disabled={sections.length >= 20}
        onClick={() => setSections([...sections, { heading: "", body: "" }])}
      >
        Add section
      </Button>
      <p className="text-sm text-slate-500">
        Prices use the selected client’s currency when you create a proposal.
      </p>
      {items.map((item, i) => (
        <div key={i} className="grid gap-2 rounded border p-3 sm:grid-cols-2">
          <Input
            label="Service"
            value={item.description}
            onChange={(e) =>
              setItems(
                items.map((x, n) =>
                  n === i ? { ...x, description: e.target.value } : x,
                ),
              )
            }
            required
          />
          <Input
            label="Quantity"
            type="number"
            min="0.01"
            step="0.01"
            value={item.quantity}
            onChange={(e) =>
              setItems(
                items.map((x, n) =>
                  n === i ? { ...x, quantity: Number(e.target.value) } : x,
                ),
              )
            }
            required
          />
          <Input
            label="Unit price"
            type="number"
            min="0"
            step="0.01"
            value={item.unitPriceCents / 100}
            onChange={(e) =>
              setItems(
                items.map((x, n) =>
                  n === i
                    ? {
                        ...x,
                        unitPriceCents: Math.round(
                          Number(e.target.value) * 100,
                        ),
                      }
                    : x,
                ),
              )
            }
            required
          />
          <Input
            label="Tax %"
            type="number"
            min="0"
            max="100"
            step="0.01"
            value={item.taxRateBps / 100}
            onChange={(e) =>
              setItems(
                items.map((x, n) =>
                  n === i
                    ? {
                        ...x,
                        taxRateBps: Math.round(Number(e.target.value) * 100),
                      }
                    : x,
                ),
              )
            }
          />
          {items.length > 1 && (
            <Button
              type="button"
              variant="secondary"
              onClick={() => setItems(items.filter((_, n) => n !== i))}
            >
              Remove service
            </Button>
          )}
        </div>
      ))}
      <Button
        type="button"
        variant="secondary"
        disabled={items.length >= 100}
        onClick={() =>
          setItems([
            ...items,
            { description: "", quantity: 1, unitPriceCents: 0, taxRateBps: 0 },
          ])
        }
      >
        Add service
      </Button>
    </ActionForm>
  );
}
