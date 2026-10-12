import { prisma } from "@/lib/db";
import { sha256 } from "@/lib/crypto";
export async function DELETE(r: Request) {
  const raw = r.headers
    .get("authorization")
    ?.match(/^Bearer (cf_mobile_.+)$/)?.[1];
  if (raw && raw.length < 121)
    await prisma.mobileSession.deleteMany({
      where: { tokenHash: sha256(raw) },
    });
  return new Response(null, { status: 204 });
}
