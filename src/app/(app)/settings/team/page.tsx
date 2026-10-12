// src/app/(app)/settings/team/page.tsx
import { ActionForm } from "@/components/action-form";
import {
  Badge,
  Button,
  Card,
  Empty,
  Input,
  PageHeader,
  Select,
} from "@/components/ui";
import {
  changeRoleAction,
  inviteMemberAction,
  removeMemberAction,
  revokeInvitationAction,
} from "@/features/team/actions";
import {
  canChangeRole,
  canInviteRole,
  canManageMember,
} from "@/features/team/rules";
import { listTeam } from "@/features/team/service";
import { requireContextOrRedirect } from "@/lib/session";

export default async function TeamPage(): Promise<JSX.Element> {
  const ctx = await requireContextOrRedirect();
  if (ctx.role !== "OWNER" && ctx.role !== "ADMIN")
    return <Empty>Only owners and admins can manage the team.</Empty>;
  const team = await listTeam(ctx);

  return (
    <>
      <PageHeader title="Team">
        <p className="text-sm text-slate-500">
          {team.members.length + team.invitations.length} of {team.seatLimit}{" "}
          seats used on the {team.plan.toLowerCase()} plan
        </p>
      </PageHeader>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="Members">
            <ul className="divide-y divide-slate-100">
              {team.members.map((m) => (
                <li
                  key={m.membershipId}
                  className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
                >
                  <div>
                    <p className="font-medium">{m.name ?? m.email}</p>
                    <p className="text-slate-500">{m.email}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {canChangeRole(ctx.role, m.role, "MEMBER") ? (
                      <form
                        action={changeRoleAction}
                        className="flex items-center gap-1"
                      >
                        <input
                          type="hidden"
                          name="membershipId"
                          value={m.membershipId}
                        />
                        <select
                          name="role"
                          defaultValue={m.role}
                          className="rounded-md border border-slate-300 px-2 py-1 text-xs"
                        >
                          <option value="ADMIN">Admin</option>
                          <option value="MEMBER">Member</option>
                          <option value="FINANCE">Finance</option>
                        </select>
                        <Button
                          variant="secondary"
                          type="submit"
                          className="px-2 py-0.5 text-xs"
                        >
                          Save
                        </Button>
                      </form>
                    ) : (
                      <Badge value={m.role} />
                    )}
                    {m.userId !== ctx.userId &&
                    canManageMember(ctx.role, m.role) ? (
                      <form action={removeMemberAction}>
                        <input
                          type="hidden"
                          name="membershipId"
                          value={m.membershipId}
                        />
                        <Button
                          variant="danger"
                          type="submit"
                          className="px-2 py-0.5 text-xs"
                        >
                          Remove
                        </Button>
                      </form>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          </Card>

          {team.invitations.length > 0 ? (
            <Card title="Pending invitations">
              <ul className="divide-y divide-slate-100">
                {team.invitations.map((i) => (
                  <li
                    key={i.id}
                    className="flex items-center justify-between py-3 text-sm"
                  >
                    <div>
                      <p className="font-medium">{i.email}</p>
                      <p className="text-xs text-slate-500">
                        {i.role.toLowerCase()} · expires{" "}
                        {i.expiresAt.toISOString().slice(0, 10)}
                      </p>
                    </div>
                    <form action={revokeInvitationAction}>
                      <input type="hidden" name="id" value={i.id} />
                      <Button
                        variant="danger"
                        type="submit"
                        className="px-2 py-0.5 text-xs"
                      >
                        Revoke
                      </Button>
                    </form>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </div>

        <Card title="Invite someone">
          {team.seatsLeft === 0 ? (
            <Empty>
              All seats are in use. Upgrade your plan to invite more people.
            </Empty>
          ) : (
            <ActionForm
              action={inviteMemberAction}
              submitLabel="Send invitation"
              resetOnSuccess
            >
              <Input label="Email" name="email" type="email" required />
              <Select label="Role" name="role" defaultValue="MEMBER">
                {canInviteRole(ctx.role, "ADMIN") ? (
                  <option value="ADMIN">
                    Admin: manages team and settings
                  </option>
                ) : null}
                <option value="MEMBER">Member: projects, clients, time</option>
                <option value="FINANCE">Finance: invoices and billing</option>
              </Select>
            </ActionForm>
          )}
        </Card>
      </div>
    </>
  );
}
