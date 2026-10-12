import { randomUUID } from "node:crypto";
import { mkdir, writeFile, readFile, unlink } from "node:fs/promises";
import path from "node:path";
import { withTenant } from "@/lib/db";
import { assertCan } from "@/lib/permissions";
import { audit } from "@/lib/audit";
import { conflict, notFound } from "@/lib/errors";
import type { WorkspaceContext } from "@/types";
const root = () => path.resolve(process.env.UPLOAD_DIR ?? "var/uploads");
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export function fileType(bytes: Buffer): string | null {
  if (bytes.subarray(0, 5).toString() === "%PDF-") return "application/pdf";
  if (
    bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  )
    return "image/png";
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255)
    return "image/jpeg";
  return null;
}
export async function upload(
  ctx: WorkspaceContext,
  projectId: string,
  file: globalThis.File,
) {
  assertCan(ctx, "project:write");
  if (!file.size || file.size > MAX_FILE_BYTES)
    throw conflict("File must be 1 byte to 10 MiB");
  const bytes = Buffer.from(await file.arrayBuffer());
  const mimeType = fileType(bytes);
  if (!mimeType) throw conflict("Only PDF, PNG and JPEG files are accepted");
  const key = randomUUID();
  await mkdir(root(), { recursive: true, mode: 0o700 });
  await writeFile(path.join(root(), key), bytes, { flag: "wx", mode: 0o600 });
  try {
    return await withTenant(ctx, async (tx) => {
      if (
        !(await tx.project.findFirst({
          where: { id: projectId, deletedAt: null },
        }))
      )
        throw notFound("Project");
      const row = await tx.file.create({
        data: {
          workspaceId: ctx.workspaceId,
          projectId,
          storageKey: key,
          filename:
            file.name.replace(/[^a-zA-Z0-9._ -]/g, "_").slice(0, 180) ||
            "attachment",
          size: bytes.length,
          mimeType,
        },
      });
      await audit(tx, ctx, "file.upload", "File", row.id);
      return row;
    });
  } catch (e) {
    await unlink(path.join(root(), key)).catch(() => {});
    throw e;
  }
}
export async function download(ctx: WorkspaceContext, id: string) {
  assertCan(ctx, "project:read");
  const row = await withTenant(ctx, (tx) =>
    tx.file.findUnique({ where: { id } }),
  );
  if (!row) throw notFound("File");
  if (!/^[0-9a-f-]{36}$/.test(row.storageKey)) throw notFound("File");
  return { row, bytes: await readFile(path.join(root(), row.storageKey)) };
}
export async function removeFile(ctx: WorkspaceContext, id: string) {
  assertCan(ctx, "project:write");
  const row = await withTenant(ctx, async (tx) => {
    const f = await tx.file.findUnique({ where: { id } });
    if (!f) throw notFound("File");
    await tx.file.delete({ where: { id } });
    await audit(tx, ctx, "file.delete", "File", id);
    return f;
  });
  if (/^[0-9a-f-]{36}$/.test(row.storageKey))
    await unlink(path.join(root(), row.storageKey)).catch(() => {});
}
