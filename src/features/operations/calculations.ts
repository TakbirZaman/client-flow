export function laborCost(
  entries: { durationSec: number; costRateCents: number }[],
): number {
  return Math.round(
    entries.reduce(
      (sum, e) => sum + (e.durationSec * e.costRateCents) / 3600,
      0,
    ),
  );
}
export function margin(revenue: number, cost: number): number | null {
  return revenue > 0 ? ((revenue - cost) / revenue) * 100 : null;
}
export function monday(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("Use YYYY-MM-DD");
  const d = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0, 10) !== value)
    throw new Error("Invalid date");
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d;
}
