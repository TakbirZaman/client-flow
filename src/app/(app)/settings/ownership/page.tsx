import { Card, PageHeader, Input, Select } from "@/components/ui";
import { ActionForm } from "@/components/action-form";
import { transferAction } from "@/features/operations/actions";
import { requireContext } from "@/lib/session";
import { listTeam } from "@/features/team/service";
import { forbidden } from "@/lib/errors";
export default async function Ownership() {
  const ctx = await requireContext();
  if (ctx.role !== "OWNER") throw forbidden();
  const team = await listTeam(ctx);
  return (
    <>
      <PageHeader title="Transfer ownership" />
      <Card>
        <p className="mb-4">
          The selected member becomes owner. You become an admin. Your password
          and the word TRANSFER are required.
        </p>
        <ActionForm action={transferAction} submitLabel="Transfer ownership">
          <Select label="New owner" name="userId">
            {team.members
              .filter((m) => m.userId !== ctx.userId)
              .map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.name ?? m.email}
                </option>
              ))}
          </Select>
          <Input
            label="Your password"
            name="password"
            type="password"
            required
            autoComplete="current-password"
          />
          <Input
            label="Type TRANSFER"
            name="confirmation"
            required
            pattern="TRANSFER"
          />
        </ActionForm>
      </Card>
    </>
  );
}
