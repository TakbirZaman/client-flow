import { prisma } from "@/lib/db";
import { redis } from "@/lib/redis";
export const dynamic = "force-dynamic";
export async function GET() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const ready = await Promise.race([
      Promise.all([
        prisma.$queryRaw`SELECT 1`,
        redis.ping(),
        redis.get("clientflow:worker:heartbeat"),
      ]).then(
        ([, pong, heartbeat]) =>
          pong === "PONG" &&
          heartbeat !== null &&
          Date.now() - Number(heartbeat) < 45000,
      ),
      new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(false), 4000);
      }),
    ]);
    return Response.json(
      { status: ready ? "ready" : "unavailable" },
      { status: ready ? 200 : 503, headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json(
      { status: "unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  } finally {
    if (timer) clearTimeout(timer);
  }
}
