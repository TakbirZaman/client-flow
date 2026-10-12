// src/app/(app)/automations/page.tsx
import { ActionForm } from "@/components/action-form";
import {
  Badge,
  Button,
  Card,
  Empty,
  Input,
  PageHeader,
  Select,
  Textarea,
} from "@/components/ui";
import {
  createAutomationAction,
  deleteAutomationAction,
  toggleAutomationAction,
} from "@/features/automations/actions";
import {
  TRIGGER_LABELS,
  TRIGGER_VARIABLES,
} from "@/features/automations/schemas";
import { listAutomations } from "@/features/automations/service";
import { formatMoney } from "@/lib/money";
import { can } from "@/lib/permissions";
import { requireContextOrRedirect } from "@/lib/session";

export default async function AutomationsPage(): Promise<JSX.Element> {
  const ctx = await requireContextOrRedirect();
  if (!can(ctx.role, "automation:manage"))
    return <Empty>Only owners and admins can manage automations.</Empty>;
  const automations = await listAutomations(ctx);
  const allVars = Array.from(new Set(Object.values(TRIGGER_VARIABLES).flat()));

  return (
    <>
      <PageHeader title="Automations" />
      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          {automations.length === 0 ? (
            <Empty>No automations yet. Try an overdue-invoice reminder.</Empty>
          ) : (
            <ul className="divide-y divide-slate-100">
              {automations.map((a) => (
                <li key={a.id} className="space-y-2 py-3 text-sm">
                  <div className="flex items-center justify-between">
                    <p className="font-medium">{a.name}</p>
                    <Badge value={a.enabled ? "ACTIVE" : "DRAFT"} />
                  </div>
                  <p className="text-slate-600">
                    When {TRIGGER_LABELS[a.trigger].toLowerCase()}
                    {a.minAmountCents !== null
                      ? ` and total is at least ${formatMoney(a.minAmountCents, "USD")}`
                      : ""}
                    , email{" "}
                    {a.recipients
                      .map((r) => (r === "CLIENT" ? "the client" : "the team"))
                      .join(" and ")}
                    .
                  </p>
                  <p className="text-xs text-slate-500">
                    Subject: {a.subject} · ran {a.runCount} times
                  </p>
                  <div className="flex gap-2">
                    <form action={toggleAutomationAction}>
                      <input type="hidden" name="id" value={a.id} />
                      <input
                        type="hidden"
                        name="enabled"
                        value={String(!a.enabled)}
                      />
                      <Button
                        variant="secondary"
                        type="submit"
                        className="px-2 py-0.5 text-xs"
                      >
                        {a.enabled ? "Pause" : "Resume"}
                      </Button>
                    </form>
                    <form action={deleteAutomationAction}>
                      <input type="hidden" name="id" value={a.id} />
                      <Button
                        variant="danger"
                        type="submit"
                        className="px-2 py-0.5 text-xs"
                      >
                        Delete
                      </Button>
                    </form>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="New automation" className="lg:col-span-2">
          <ActionForm
            action={createAutomationAction}
            submitLabel="Create automation"
            resetOnSuccess
          >
            <Input
              label="Name"
              name="name"
              placeholder="Overdue reminder"
              required
            />
            <Select label="When" name="trigger" defaultValue="INVOICE_OVERDUE">
              {Object.entries(TRIGGER_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
            <Input
              label="Only if total is at least (optional)"
              name="minAmount"
              type="number"
              min={0}
              step="0.01"
            />
            <Select label="Email" name="to" defaultValue="CLIENT">
              <option value="CLIENT">The client</option>
              <option value="TEAM">Owners and admins</option>
            </Select>
            <Input
              label="Subject"
              name="subject"
              defaultValue="Reminder: invoice {{invoice_number}} is overdue"
              required
            />
            <Textarea
              label="Message"
              name="body"
              required
              defaultValue={
                "Hi {{client_name}},\n\nInvoice {{invoice_number}} for {{invoice_total}} was due on {{invoice_due_date}}. Could you take a look when you get a chance?\n\nThanks,\n{{workspace_name}}"
              }
            />
            <p className="text-xs text-slate-500">
              Variables: {allVars.map((v) => `{{${v}}}`).join(" ")}. Each
              automation runs at most once per invoice or proposal.
            </p>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
