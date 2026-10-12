import { Card, PageHeader, Input, Select, Button } from "@/components/ui";
import { ActionForm } from "@/components/action-form";
import { analytics } from "@/features/operations/service";
import { capacityAction, allocateAction } from "@/features/operations/actions";
import { requireContext } from "@/lib/session";
import { formatMoney } from "@/lib/money";
export default async function Analytics({
  searchParams,
}: {
  searchParams: Promise<{ week?: string }>;
}) {
  const data = await analytics(
    await requireContext(),
    (await searchParams).week ?? new Date().toISOString().slice(0, 10),
  );
  return (
    <div className="space-y-6">
      <PageHeader title="Profitability & capacity" />
      <Card title="Client profitability">
        <p className="mb-4 text-sm text-slate-500">
          Paid invoice revenue excluding tax, less all tracked labor at current
          member cost rates. Estimates exclude expenses and refunds. Profit is
          unavailable when a rate is missing or its currency differs from the
          client’s billing currency; no currency conversion is assumed.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr>
                {["Client", "Revenue", "Labor cost", "Profit", "Margin"].map(
                  (x) => (
                    <th key={x} className="p-2 text-left">
                      {x}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {data.clients.map((c) => (
                <tr key={c.id}>
                  <td className="p-2">
                    {c.name}
                    {c.missingRates
                      ? " — missing cost rate"
                      : c.currencyMismatch
                        ? " — cost currency mismatch"
                        : ""}
                  </td>
                  <td>{formatMoney(c.revenue, c.currency)}</td>
                  <td>
                    {c.cost === null ? "—" : formatMoney(c.cost, c.currency)}
                  </td>
                  <td>
                    {c.profit === null
                      ? "—"
                      : formatMoney(c.profit, c.currency)}
                  </td>
                  <td>{c.margin === null ? "—" : `${c.margin.toFixed(1)}%`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <Card title="Weekly capacity">
        <form className="mb-4 flex gap-3">
          <Input
            name="week"
            type="date"
            defaultValue={data.start.toISOString().slice(0, 10)}
          />
          <Button>View week</Button>
        </form>
        <div className="grid gap-4 md:grid-cols-2">
          {data.members.map((m) => {
            const hours = data.allocations
              .filter((a) => a.userId === m.userId)
              .reduce((s, a) => s + a.hours, 0);
            return (
              <div key={m.id} className="rounded border p-3">
                <p
                  className={
                    hours > m.weeklyCapacityHours
                      ? "text-red-600"
                      : "font-medium"
                  }
                >
                  {m.user.name ?? m.user.email}: {hours}/{m.weeklyCapacityHours}
                  h planned
                </p>
                <ActionForm action={capacityAction} submitLabel="Save capacity">
                  <input type="hidden" name="userId" value={m.userId} />
                  <Input
                    label="Cost per hour (cents)"
                    name="costRateCents"
                    type="number"
                    min="0"
                    defaultValue={m.costRateCents}
                  />
                  <Input
                    label="Cost currency (e.g. USD)"
                    name="costCurrency"
                    pattern="[A-Z]{3}"
                    maxLength={3}
                    defaultValue={m.costCurrency}
                    required
                  />
                  <Input
                    label="Hours per week"
                    name="weeklyCapacityHours"
                    type="number"
                    min="0"
                    max="168"
                    defaultValue={m.weeklyCapacityHours}
                  />
                </ActionForm>
              </div>
            );
          })}
        </div>
      </Card>
      <Card title="Allocate project hours">
        <ActionForm action={allocateAction} submitLabel="Save allocation">
          <Select label="Member" name="userId">
            {data.members.map((m) => (
              <option key={m.id} value={m.userId}>
                {m.user.name ?? m.user.email}
              </option>
            ))}
          </Select>
          <Select label="Project" name="projectId">
            {data.clients.flatMap((c) =>
              c.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {c.name} / {p.name}
                </option>
              )),
            )}
          </Select>
          <Input
            label="Week"
            name="week"
            type="date"
            defaultValue={data.start.toISOString().slice(0, 10)}
          />
          <Input
            label="Planned hours (0 removes the load)"
            name="hours"
            type="number"
            min="0"
            max="168"
            required
          />
        </ActionForm>
        <ul className="mt-4 text-sm">
          {data.allocations.map((a) => (
            <li key={a.id}>
              {data.members.find((m) => m.userId === a.userId)?.user.email} ·{" "}
              {
                data.clients
                  .flatMap((c) => c.projects)
                  .find((p) => p.id === a.projectId)?.name
              }{" "}
              · {a.hours}h
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
