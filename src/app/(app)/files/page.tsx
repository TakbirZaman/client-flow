import { Card, PageHeader, Input, Select } from "@/components/ui";
import { ActionForm } from "@/components/action-form";
import { uploadAction, deleteFileAction } from "@/features/files/actions";
import { requireContext } from "@/lib/session";
import { withTenant } from "@/lib/db";
export default async function Files() {
  const ctx = await requireContext();
  const data = await withTenant(ctx, async (tx) => ({
    projects: await tx.project.findMany({ where: { deletedAt: null } }),
    files: await tx.file.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
      include: { project: true },
    }),
  }));
  return (
    <div className="space-y-6">
      <PageHeader title="Project files" />
      <Card title="Upload">
        <p className="mb-3 text-sm">
          PDF, PNG or JPEG · up to 10 MiB. Files are private to your workspace.
        </p>
        <ActionForm action={uploadAction} submitLabel="Upload file">
          <Select label="Project" name="projectId">
            {data.projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
          <Input
            label="File"
            name="file"
            type="file"
            accept="application/pdf,image/png,image/jpeg"
            required
          />
        </ActionForm>
      </Card>
      <Card title="Recent files">
        <ul className="space-y-4">
          {data.files.map((f) => (
            <li key={f.id} className="flex justify-between gap-4">
              <a
                className="text-brand-600 underline"
                href={`/files/${f.id}/download`}
              >
                {f.filename} · {f.project?.name} · {Math.ceil(f.size / 1024)}{" "}
                KiB
              </a>
              <ActionForm action={deleteFileAction} submitLabel="Delete">
                <input type="hidden" name="id" value={f.id} />
              </ActionForm>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
