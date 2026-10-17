// ─────────────────────────────────────────────────────────────────────────────
// Redis Connection — Shared across BullMQ, sessions, and rate limiting
// ─────────────────────────────────────────────────────────────────────────────
// BullMQ requires its own IORedis instances (it manages its own pub/sub
// connections internally). We export a factory so each consumer gets a
// dedicated connection, plus a shared singleton for rate-limit counters
// and idempotency checks.

import IORedis from "ioredis";
import { env } from "./env";

/**
 * Create a new IORedis connection. BullMQ needs dedicated connections —
 * do NOT share a single instance between Queue and Worker.
 */
export function createRedisConnection(): IORedis {
  return new IORedis(env.REDIS_URL, {
    maxRetriesPerRequest: null, // Required by BullMQ
    enableReadyCheck: false,
  });
}

/**
 * Shared Redis client for rate limiting, idempotency, and session store.
 * NOT used by BullMQ queues/workers (they get their own via the factory).
 */
export const redis = new IORedis(env.REDIS_URL, {
  maxRetriesPerRequest: null,
});
