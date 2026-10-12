import { NextResponse } from "next/server";
import { requireContext } from "@/lib/session";
import { finishOAuth } from "@/features/integrations/service";
import { providerSchema } from "@/features/integrations/providers";
import { getConfig } from "@/lib/config";
export async function GET(
  r: Request,
  { params }: { params: Promise<{ provider: string }> },
) {
  const u = new URL(r.url);
  try {
    await finishOAuth(
      await requireContext(),
      providerSchema.parse((await params).provider),
      u.searchParams.get("state") ?? "",
      u.searchParams.get("code") ?? "",
      u.searchParams.get("realmId"),
    );
    return NextResponse.redirect(
      `${getConfig().APP_URL}/settings/integrations?connected=1`,
    );
  } catch {
    return NextResponse.redirect(
      `${getConfig().APP_URL}/settings/integrations?error=1`,
    );
  }
}
