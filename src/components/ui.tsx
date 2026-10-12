// src/components/ui.tsx
import clsx from "clsx";
import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react";

type Variant = "primary" | "secondary" | "danger";

const variants: Record<Variant, string> = {
  primary: "bg-brand-600 text-white hover:bg-brand-700",
  secondary: "bg-white text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50",
  danger: "bg-white text-red-600 ring-1 ring-red-300 hover:bg-red-50",
};

export function Button({
  variant = "primary",
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
}): JSX.Element {
  return (
    <button
      className={clsx(
        "inline-flex items-center justify-center rounded-md px-3 py-1.5 text-sm font-medium transition disabled:opacity-50",
        variants[variant],
        className,
      )}
      {...props}
    />
  );
}

const field =
  "w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500";

export function Input({
  label,
  className,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label?: string }): JSX.Element {
  return (
    <label className="block text-sm">
      {label ? (
        <span className="mb-1 block font-medium text-slate-700">{label}</span>
      ) : null}
      <input className={clsx(field, className)} {...props} />
    </label>
  );
}

export function Textarea({
  label,
  className,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label?: string;
}): JSX.Element {
  return (
    <label className="block text-sm">
      {label ? (
        <span className="mb-1 block font-medium text-slate-700">{label}</span>
      ) : null}
      <textarea rows={4} className={clsx(field, className)} {...props} />
    </label>
  );
}

export function Select({
  label,
  className,
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & { label?: string }): JSX.Element {
  return (
    <label className="block text-sm">
      {label ? (
        <span className="mb-1 block font-medium text-slate-700">{label}</span>
      ) : null}
      <select className={clsx(field, className)} {...props}>
        {children}
      </select>
    </label>
  );
}

export function Card({
  title,
  children,
  className,
}: {
  title?: string;
  children: ReactNode;
  className?: string;
}): JSX.Element {
  return (
    <section
      className={clsx(
        "rounded-lg border border-slate-200 bg-white p-4 shadow-sm",
        className,
      )}
    >
      {title ? (
        <h2 className="mb-3 text-sm font-semibold text-slate-800">{title}</h2>
      ) : null}
      {children}
    </section>
  );
}

const tones: Record<string, string> = {
  DRAFT: "bg-slate-100 text-slate-700",
  SENT: "bg-blue-100 text-blue-700",
  VIEWED: "bg-indigo-100 text-indigo-700",
  PAID: "bg-green-100 text-green-700",
  OVERDUE: "bg-red-100 text-red-700",
  VOID: "bg-slate-200 text-slate-500",
  ACTIVE: "bg-green-100 text-green-700",
  ACCEPTED: "bg-green-100 text-green-700",
  DECLINED: "bg-red-100 text-red-700",
};

export function Badge({ value }: { value: string }): JSX.Element {
  return (
    <span
      className={clsx(
        "rounded-full px-2 py-0.5 text-xs font-medium",
        tones[value] ?? "bg-slate-100 text-slate-700",
      )}
    >
      {value.replace("_", " ")}
    </span>
  );
}

export function PageHeader({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}): JSX.Element {
  return (
    <div className="mb-6 flex items-center justify-between">
      <h1 className="text-xl font-semibold">{title}</h1>
      {children}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }): JSX.Element {
  return <p className="py-8 text-center text-sm text-slate-500">{children}</p>;
}
