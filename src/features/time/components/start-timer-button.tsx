// src/features/time/components/start-timer-button.tsx
"use client";

import { Button } from "@/components/ui";
import { useTimerStore } from "@/features/time/timer-store";

export function StartTimerButton({
  taskId,
  title,
}: {
  taskId: string;
  title: string;
}): JSX.Element {
  const { running, start } = useTimerStore();
  return (
    <Button
      variant="secondary"
      className="px-2 py-0.5 text-xs"
      disabled={Boolean(running)}
      onClick={() => start(taskId, title)}
    >
      ▶ Timer
    </Button>
  );
}
