// src/components/action-form.tsx
"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { useFormState, useFormStatus } from "react-dom";
import clsx from "clsx";
import { Button } from "@/components/ui";
import type { ActionState } from "@/types";

function Submit({ label }: { label: string }): JSX.Element {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending}>
      {pending ? "Working…" : label}
    </Button>
  );
}

interface ActionFormProps {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  submitLabel: string;
  children: ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
  redirectTo?: string;
}

/** Progressive-enhancement form: server action + inline error/success state. */
export function ActionForm({
  action,
  submitLabel,
  children,
  className,
  resetOnSuccess,
  redirectTo,
}: ActionFormProps): JSX.Element {
  const router = useRouter();
  const [state, formAction] = useFormState(action, null);
  const ref = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.ok && state.id && redirectTo)
      router.push(redirectTo.replace("{id}", encodeURIComponent(state.id)));
    if (state?.ok && resetOnSuccess) ref.current?.reset();
  }, [state, resetOnSuccess, redirectTo, router]);

  return (
    <form
      ref={ref}
      action={formAction}
      className={clsx("space-y-3", className)}
    >
      {children}
      {state && !state.ok ? (
        <div
          role="alert"
          className="rounded-md bg-red-50 p-2 text-sm text-red-700"
        >
          <p>{state.message}</p>
          {state.fieldErrors
            ? Object.entries(state.fieldErrors).map(([field, errors]) => (
                <p key={field} className="text-xs">
                  {field}: {errors?.join(", ")}
                </p>
              ))
            : null}
        </div>
      ) : null}
      {state?.ok && state.message ? (
        <p className="break-all rounded-md bg-green-50 p-2 text-sm text-green-700">
          {state.message}
        </p>
      ) : null}
      <Submit label={submitLabel} />
    </form>
  );
}
