import { requireContext } from "@/lib/session";
import { download } from "@/features/files/service";
export async function GET(
  _r: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { row, bytes } = await download(
    await requireContext(),
    (await params).id,
  );
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": row.mimeType,
      "Content-Disposition": `attachment; filename="${row.filename}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
      "Content-Security-Policy": "sandbox",
    },
  });
}
