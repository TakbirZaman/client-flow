// src/features/ai/components/ai-draft-panel.tsx
"use client";

import { useState, useTransition } from "react";
import { Button, Select, Textarea } from "@/components/ui";
import type { Draft } from "@/lib/action";
import type { ActionState } from "@/types";

interface Option {
  label: string;
  value: string;
}

interface Props {
  title: string;
  hint: string;
  generate: (option?: string) => Promise<Draft<{ text: string }>>;
  send: (text: string) => Promise<ActionState>;
  sendLabel: string;
  options?: { label: string; choices: Option[] };
}

/** AI output is only ever a draft: it lands in an editable box and nothing is sent until the person clicks Send. */
export function AiDraftPanel({
  title,
  hint,
  generate,
  send,
  sendLabel,
  options,
}: Props): JSX.Element {
  const [text, setText] = useState("");
  const [option, setOption] = useState<string | undefined>(undefined);
  const [message, setMessage] = useState<{
    kind: "error" | "ok";
    text: string;
  } | null>(null);
  const [pending, startTransition] = useTransition();

  const onGenerate = (): void => {
    setMessage(null);
    startTransition(async () => {
      const result = await generate(option);
      if (result.ok) setText(result.text);
      else setMessage({ kind: "error", text: result.message });
    });
  };

  const onSend = (): void => {
    setMessage(null);
    startTransition(async () => {
      const result = await send(text);
      if (result?.ok) {
        setMessage({ kind: "ok", text: "Queued for delivery." });
        setText("");
      } else {
        setMessage({
          kind: "error",
          text: result && !result.ok ? result.message : "Could not send",
        });
      }
    });
  };

  return (
    <div className="space-y-3 rounded-lg border border-brand-100 bg-brand-50/40 p-4">
      <div>
        <h3 className="text-sm font-semibold">✨ {title}</h3>
        <p className="text-xs text-slate-500">{hint}</p>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        {options ? (
          <Select
            label={options.label}
            value={option ?? ""}
            onChange={(e) => setOption(e.target.value || undefined)}
          >
            <option value="">Auto</option>
            {options.choices.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </Select>
        ) : null}
        <Button
          type="button"
          variant="secondary"
          onClick={onGenerate}
          disabled={pending}
        >
          {pending ? "Working…" : text ? "Regenerate draft" : "Generate draft"}
        </Button>
      </div>
      {text ? (
        <>
          <Textarea
            label="Review and edit before sending"
            rows={9}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <Button
            type="button"
            onClick={onSend}
            disabled={pending || text.trim().length < 10}
          >
            {sendLabel}
          </Button>
        </>
      ) : null}
      {message ? (
        <p
          role={message.kind === "error" ? "alert" : "status"}
          className={
            message.kind === "error"
              ? "rounded-md bg-red-50 p-2 text-sm text-red-700"
              : "rounded-md bg-green-50 p-2 text-sm text-green-700"
          }
        >
          {message.text}
        </p>
      ) : null}
    </div>
  );
}
