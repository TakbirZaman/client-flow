import { TemplateEditor } from "@/features/templates/editor";
import { proposalContentSchema } from "@/features/proposals/schemas";
import { Card, PageHeader, Input, Select } from "@/components/ui";
import { ActionForm } from "@/components/action-form";
import { templateAction } from "@/features/templates/actions";
import { requireContext } from "@/lib/session";
import { prisma, withTenant } from "@/lib/db";
export default async function Templates() {
  const ctx = await requireContext();
  const data = await withTenant(ctx, async (tx) => ({
    own: await tx.template.findMany({ orderBy: { createdAt: "desc" } }),
    clients: await tx.client.findMany({ where: { deletedAt: null } }),
  }));
  const market = await prisma.marketplaceTemplate.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return (
    <div className="space-y-6">
      <PageHeader title="Templates & marketplace" />
      <Card title="Create reusable proposal template">
        <TemplateEditor />
      </Card>
      <div className="grid gap-6 md:grid-cols-2">
        <Card title="Your templates">
          {data.own.map((t) => (
            <div key={t.id} className="mb-4 space-y-3 border-b pb-4">
              <h3>{t.title}</h3>
              <ActionForm
                action={templateAction}
                submitLabel="Create draft proposal"
                redirectTo="/proposals/{id}"
              >
                <input type="hidden" name="op" value="use" />
                <input type="hidden" name="id" value={t.id} />
                <Select label="Client" name="clientId">
                  {data.clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </ActionForm>
              {["OWNER", "ADMIN"].includes(ctx.role) && (
                <details>
                  <summary>Publish a public copy</summary>
                  <p className="my-2 text-sm">
                    All sections and prices become visible to other workspaces.
                    Remove private client details first.
                  </p>
                  <ActionForm action={templateAction} submitLabel="Publish">
                    <input type="hidden" name="op" value="publish" />
                    <input type="hidden" name="id" value={t.id} />
                    <Input
                      name="confirmation"
                      label="Type PUBLISH"
                      pattern="PUBLISH"
                      required
                    />
                  </ActionForm>
                </details>
              )}
            </div>
          ))}
        </Card>
        <Card title="Community marketplace">
          {market.map((t) => (
            <div key={t.id} className="mb-4 space-y-3 border-b pb-4">
              <h3>{t.title}</h3>
              <details>
                <summary>Preview</summary>
                <div className="space-y-2 p-3 text-sm">
                  {proposalContentSchema
                    .parse(t.contentJson)
                    .sections.map((s, i) => (
                      <div key={i}>
                        <h4 className="font-semibold">{s.heading}</h4>
                        <p className="whitespace-pre-wrap">{s.body}</p>
                      </div>
                    ))}
                  <ul>
                    {proposalContentSchema
                      .parse(t.contentJson)
                      .items.map((item, i) => (
                        <li key={i}>
                          {item.description}: {item.quantity} ×{" "}
                          {(item.unitPriceCents / 100).toFixed(2)} +{" "}
                          {item.taxRateBps / 100}% tax
                        </li>
                      ))}
                  </ul>
                </div>
              </details>
              <ActionForm
                action={templateAction}
                submitLabel="Install private copy"
              >
                <input type="hidden" name="op" value="install" />
                <input type="hidden" name="id" value={t.id} />
              </ActionForm>
              {t.publisherWorkspaceId === ctx.workspaceId && (
                <ActionForm action={templateAction} submitLabel="Unpublish">
                  <input type="hidden" name="op" value="unpublish" />
                  <input type="hidden" name="id" value={t.id} />
                </ActionForm>
              )}
            </div>
          ))}
          {!market.length && <p>No community templates published yet.</p>}
        </Card>
      </div>
    </div>
  );
}
