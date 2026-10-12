// src/app/(app)/error.tsx
"use client";

import { Button, Card } from "@/components/ui";

export default function AppError({
  reset,
}: {
  error: Error;
  reset: () => void;
}): JSX.Element {
  return (
    <Card className="mx-auto max-w-md text-center">
      <p className="mb-3 text-sm">Something went wrong loading this page.</p>
      <Button onClick={reset}>Try again</Button>
    </Card>
  );
}
