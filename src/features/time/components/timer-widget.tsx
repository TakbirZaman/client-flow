// src/features/time/components/timer-widget.tsx
"use client";

import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui";
import { logTimeAction } from "@/features/time/actions";
import { useTimerStore } from "@/features/time/timer-store";

function format(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return [h, m, s].map((n) => String(n).padStart(2, "0")).join(":");
}

export function TimerWidget(): JSX.Element | null {
  const { running, clear } = useTimerStore();
  const [mounted, setMounted] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [running]);

  if (!mounted || !running) return null;
  const elapsed = Math.max(1, Math.floor((now - running.startedAt) / 1000));

  const stop = (): void => {
    setError(null);
    startTransition(async () => {
      const result = await logTimeAction({
        taskId: running.taskId,
        startedAt: new Date(running.startedAt).toISOString(),
        durationSec: elapsed,
        billable: true,
      });
      if (result?.ok) clear();
      else setError(result?.message ?? "Could not save time");
    });
  };

  return (
    <div className="flex items-center gap-3 rounded-md bg-brand-50 px-3 py-1 text-sm">
      <span className="max-w-[180px] truncate font-medium">
        {running.title}
      </span>
      <span className="font-mono tabular-nums">{format(elapsed)}</span>
      <Button onClick={stop} disabled={pending} className="py-1">
        Stop &amp; save
      </Button>
      {error ? <span className="text-xs text-red-600">{error}</span> : null}
    </div>
  );
}
