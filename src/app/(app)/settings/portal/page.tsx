import { Card, PageHeader, Input } from "@/components/ui";
import { ActionForm } from "@/components/action-form";
import {
  brandingAction,
  domainAction,
  verifyDomainAction,
  removeDomainAction,
} from "@/features/branding/actions";
import { brandingSchema } from "@/features/branding/service";
import { requireContext } from "@/lib/session";
import { assertManager } from "@/lib/manage";
import { prisma } from "@/lib/db";
export default async function Branding() {
  const ctx = await requireContext();
  await assertManager(ctx);
  const w = await prisma.workspace.findUniqueOrThrow({
    where: { id: ctx.workspaceId },
  });
  if (!["AGENCY", "ENTERPRISE"].includes(w.plan))
    return (
      <Card title="Agency feature">
        White-label branding and custom portal domains are available on Agency
        and Enterprise.
      </Card>
    );
  const b = brandingSchema.safeParse(w.brandingJson).data;
  const domains = await prisma.domain.findMany({
    where: { workspaceId: ctx.workspaceId },
  });
  return (
    <div className="space-y-6">
      <PageHeader title="White-label portal" />
      <Card title="Branding">
        <ActionForm action={brandingAction} submitLabel="Save branding">
          <Input
            label="Display name"
            name="name"
            defaultValue={b?.name ?? w.name}
            required
          />
          <Input
            label="Brand color"
            name="color"
            type="color"
            defaultValue={b?.color ?? "#4f46e5"}
          />
          <Input
            label="Logo HTTPS URL"
            name="logoUrl"
            type="url"
            defaultValue={b?.logoUrl ?? ""}
          />
        </ActionForm>
      </Card>
      <Card title="Custom domains">
        <p className="mb-4 text-sm">
          Add the TXT record below, point the hostname to your deployment, and
          configure HTTPS at your hosting provider. Verification proves DNS
          ownership; it does not provision hosting or a certificate.
        </p>
        <ActionForm action={domainAction} submitLabel="Register domain">
          <Input
            label="Hostname"
            name="hostname"
            placeholder="clients.example.com"
            required
          />
        </ActionForm>
        {domains.map((d) => (
          <div className="my-4 space-y-2 rounded border p-3" key={d.id}>
            <p>
              {d.hostname} — {d.verifiedAt ? "Verified" : "Awaiting DNS"}
            </p>
            <p className="break-all text-xs">
              TXT _clientflow.{d.hostname}: {d.verificationToken}
            </p>
            <ActionForm action={verifyDomainAction} submitLabel="Verify DNS">
              <input type="hidden" name="id" value={d.id} />
            </ActionForm>
            <ActionForm action={removeDomainAction} submitLabel="Remove domain">
              <input type="hidden" name="id" value={d.id} />
            </ActionForm>
          </div>
        ))}
      </Card>
    </div>
  );
}
