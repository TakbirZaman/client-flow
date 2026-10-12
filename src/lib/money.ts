// src/lib/money.ts
/** Money is integer cents + currency code. Never floats. */

export interface LineInput {
  description: string;
  quantity: number;
  unitPriceCents: number;
  taxRateBps: number;
}

export interface Totals {
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
}

export function computeTotals(lines: LineInput[]): Totals {
  let subtotalCents = 0;
  let taxCents = 0;
  for (const line of lines) {
    const lineSubtotal = Math.round(line.quantity * line.unitPriceCents);
    subtotalCents += lineSubtotal;
    taxCents += Math.round((lineSubtotal * line.taxRateBps) / 10_000);
  }
  const totalCents = subtotalCents + taxCents;
  if (
    ![subtotalCents, taxCents, totalCents].every(
      (n) => Number.isSafeInteger(n) && n >= 0 && n <= 2147483647,
    )
  )
    throw new Error("Invoice total exceeds the supported amount");
  return { subtotalCents, taxCents, totalCents };
}

export function formatMoney(cents: number, currency: string): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(
    cents / 100,
  );
}

export function formatInvoiceNumber(counter: number): string {
  return `INV-${String(counter).padStart(4, "0")}`;
}

/** Platform fee on client payments (0.5%, per blueprint), rounded to whole cents. */
export const PLATFORM_FEE_BPS = 50;

export function platformFeeCents(totalCents: number): number {
  return Math.round((totalCents * PLATFORM_FEE_BPS) / 10_000);
}
