import { NextResponse } from "next/server";
import { requireContext } from "@/lib/session";
import { startOAuth } from "@/features/integrations/service";
import { providerSchema } from "@/features/integrations/providers";
export async function GET(
  _r: Request,
  { params }: { params: Promise<{ provider: string }> },
) {
  return NextResponse.redirect(
    await startOAuth(
      await requireContext(),
      providerSchema.parse((await params).provider),
    ),
  );
}
