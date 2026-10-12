import { Card, PageHeader } from "@/components/ui";
import { requireContext } from "@/lib/session";
import { assertManager } from "@/lib/manage";
import { withTenant } from "@/lib/db";
export default async function Compliance() {
  const ctx = await requireContext();
  await assertManager(ctx);
  const data = await withTenant(ctx, async (tx) => ({
    logs: await tx.auditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    members: await tx.membership.findMany({
      where: { workspaceId: ctx.workspaceId },
      include: { user: { select: { email: true, totpEnabledAt: true } } },
    }),
  }));
  return (
    <div className="space-y-6">
      <PageHeader title="Security evidence" />
      <Card title="Readiness">
        <p>
          This evidence view supports internal SOC 2 preparation. It is not a
          certification or an auditor’s opinion. Operational controls, access
          reviews, restore drills and vendor reviews are documented in
          docs/SECURITY-READINESS.md.
        </p>
        <ul className="mt-4">
          {data.members.map((m) => (
            <li key={m.id}>
              {m.user.email} · {m.role} · 2FA{" "}
              {m.user.totpEnabledAt ? "enabled" : "not enabled"}
            </li>
          ))}
        </ul>
      </Card>
      <Card title="Recent append-only audit entries">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr>
                <th>When</th>
                <th>Actor</th>
                <th>Action</th>
                <th>Entity</th>
              </tr>
            </thead>
            <tbody>
              {data.logs.map((l) => (
                <tr key={l.id}>
                  <td className="p-2">{l.createdAt.toISOString()}</td>
                  <td>{l.actorId}</td>
                  <td>{l.action}</td>
                  <td>
                    {l.entity} / {l.entityId}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
