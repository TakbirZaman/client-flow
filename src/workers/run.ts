import { startWorkers } from "./index";
import { prisma } from "@/lib/db";
import { logger } from "@/lib/logger";
async function main() {
  const worker = await startWorkers();
  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    await worker.close();
    await prisma.$disconnect();
    process.exit(0);
  };
  process.on("SIGTERM", () => {
    void stop().catch((error) => {
      logger.error({ err: error }, "shutdown failed");
      process.exit(1);
    });
  });
  process.on("SIGINT", () => {
    void stop().catch((error) => {
      logger.error({ err: error }, "shutdown failed");
      process.exit(1);
    });
  });
}
main().catch((error) => {
  logger.fatal({ err: error }, "worker crashed on startup");
  process.exit(1);
});
