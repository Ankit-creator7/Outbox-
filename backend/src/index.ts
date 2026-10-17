// ─────────────────────────────────────────────────────────────────────────────
// Server Entry Point
// ─────────────────────────────────────────────────────────────────────────────

import http from "http";
import { app } from "./app";
import { env } from "./config/env";
import { redis } from "./config/redis";
import { prisma } from "./lib/prisma";
import { logger } from "./lib/logger";
import { initializeElasticsearchIndex } from "./config/elasticsearch";

const server = http.createServer(app);

async function startServer() {
  try {
    // 1. Initialize Elasticsearch Index & Mappings (idempotent)
    await initializeElasticsearchIndex();

    // 2. Start HTTP server
    server.listen(env.PORT, () => {
      logger.info(
        `🚀 Express API server running at http://localhost:${env.PORT} in ${env.NODE_ENV} mode`
      );
      logger.info(
        `📊 Bull Board queue dashboard available at http://localhost:${env.PORT}/admin/queues`
      );
      logger.info(
        `🔐 Authentication endpoints available at http://localhost:${env.PORT}/auth`
      );
    });
  } catch (error) {
    logger.error({ error }, "Fatal error during server startup");
    process.exit(1);
  }
}

// ─── Graceful Shutdown ──────────────────────────────────────────────────────
const signals = ["SIGINT", "SIGTERM"];

signals.forEach((signal) => {
  process.on(signal, async () => {
    logger.info(`Received ${signal}. Starting graceful shutdown...`);

    server.close(async () => {
      logger.info("HTTP server closed.");

      try {
        await prisma.$disconnect();
        logger.info("PostgreSQL client disconnected.");

        await redis.quit();
        logger.info("Redis client disconnected.");

        process.exit(0);
      } catch (err) {
        logger.error({ err }, "Error during cleanup on shutdown");
        process.exit(1);
      }
    });

    // Force exit after 10 seconds if graceful close hangs
    setTimeout(() => {
      logger.error("Forced shutdown due to timeout.");
      process.exit(1);
    }, 10000);
  });
});

startServer();
