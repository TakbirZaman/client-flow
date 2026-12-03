import { NextResponse } from "next/server";

export async function GET(): Promise<NextResponse> {
  return NextResponse.json(
    { error: "Use the authenticated integration settings form to connect providers." },
    { status: 405, headers: { Allow: "POST" } },
  );
}
