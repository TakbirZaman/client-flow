import { NextResponse } from "next/server";
import { requireContext } from "@/lib/session";
import { finishOAuth } from "@/features/integrations/service";
import { providerSchema } from "@/features/integrations/providers";
import { getConfig } from "@/lib/config";
import { z } from "zod";
import { z } from "zod";
export async function GET(
  r: Request,
  { params }: { params: Promise<{ provider: string }> },
) {
  const u = new URL(r.url);
  const callback = z.object({ state: z.string().length(43).regex(/^[A-Za-z0-9_-]+$/), code: z.string().min(1).max(4096), realmId: z.string().regex(/^\d{1,32}$/).optional() }).safeParse({ state: u.searchParams.get('state'), code: u.searchParams.get('code'), realmId: u.searchParams.get('realmId') ?? undefined });
  try {
    if (!callback.success) throw new Error('Invalid OAuth callback parameters');
    await finishOAuth(
      await requireContext(),
      providerSchema.parse((await params).provider),
      callback.data.state,
      callback.data.code,
      callback.data.realmId ?? null,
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
