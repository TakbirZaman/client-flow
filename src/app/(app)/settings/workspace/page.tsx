// src/app/(app)/settings/workspace/page.tsx
import { ActionForm } from "@/components/action-form";
import { Card, Empty, Input, PageHeader } from "@/components/ui";
import { getAiUsageSummary } from "@/features/ai/guard";
import { setDefaultRateAction } from "@/features/workspaces/actions";
import { getDefaultRate } from "@/features/workspaces/service";
import { requireContextOrRedirect } from "@/lib/session";

export default async function WorkspaceSettingsPage(): Promise<JSX.Element> {
  const ctx = await requireContextOrRedirect();
  if (ctx.role !== "OWNER" && ctx.role !== "ADMIN")
    return <Empty>Only owners and admins can change workspace settings.</Empty>;
  const [rate, usage] = await Promise.all([
    getDefaultRate(ctx),
    getAiUsageSummary(ctx),
  ]);
  const pct = Math.min(
    100,
    Math.round((usage.spentMicros / usage.budgetMicros) * 100),
  );
  return (
    <>
      <PageHeader title="Workspace settings" />
      <div className="grid max-w-3xl gap-6 md:grid-cols-2">
        <Card title="Default hourly rate">
          <p className="mb-3 text-xs text-slate-500">
            Applied to tracked time that has no rate of its own. Powers
            over-budget warnings.
          </p>
          <ActionForm action={setDefaultRateAction} submitLabel="Save rate">
            <Input
              label="Rate per hour"
              name="rate"
              type="number"
              min={0}
              step="0.01"
              defaultValue={rate === null ? "" : (rate / 100).toString()}
            />
          </ActionForm>
        </Card>
        <Card title="AI credits this month">
          <p className="text-2xl font-semibold">{pct}% used</p>
          <progress className="mt-2 h-2 w-full" max={100} value={pct} />
          <p className="mt-2 text-xs text-slate-500">
            ${(usage.spentMicros / 1_000_000).toFixed(2)} of $
            {(usage.budgetMicros / 1_000_000).toFixed(2)}. Resets on the 1st
            (UTC).
          </p>
        </Card>
      </div>
    </>
  );
}
