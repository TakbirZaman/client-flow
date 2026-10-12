// src/features/time/timer-store.ts
import { create } from "zustand";
import { persist } from "zustand/middleware";

interface RunningTimer {
  taskId: string;
  title: string;
  startedAt: number;
}

interface TimerState {
  running: RunningTimer | null;
  start: (taskId: string, title: string) => void;
  clear: () => void;
}

/** Client-only global state: survives reloads via localStorage. */
export const useTimerStore = create<TimerState>()(
  persist(
    (set) => ({
      running: null,
      start: (taskId, title) =>
        set({ running: { taskId, title, startedAt: Date.now() } }),
      clear: () => set({ running: null }),
    }),
    { name: "clientflow-timer" },
  ),
);
