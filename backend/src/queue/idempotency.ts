// ─────────────────────────────────────────────────────────────────────────────
// Idempotency Guard — Prevent Double-Sends Across Restarts
// ─────────────────────────────────────────────────────────────────────────────
//
// THE PROBLEM
// ───────────
// BullMQ persists delayed jobs in Redis. On server restart, the worker picks
// up where it left off. But if the server crashed *after* sending the email
// and *before* marking the job as complete, BullMQ will retry the job.
// Without an idempotency check, the recipient gets a duplicate email.
//
// THE SOLUTION — Two-Layer Defense
// ────────────────────────────────
// Layer 1 (Fast Path): Redis SET NX with 24-hour TTL
//   - Checked before every SMTP send
//   - If the key already exists → skip (already sent)
//   - If the key doesn't exist → set it and proceed to send
//   - This is the hot path; it must be sub-millisecond
//
// Layer 2 (Durable Path): Postgres UNIQUE constraint on emails.idempotency_key
//   - After successful SMTP send, we INSERT/UPDATE the email row
//   - If the server crashes between Redis SET and Postgres write, the Redis
//     key will expire after 24h, but the Postgres unique constraint prevents
//     a second INSERT. This is the safety net.
//
// KEY GENERATION
// ──────────────
// idempotencyKey = SHA-256(campaignId + recipientEmail + scheduledRunTimestamp)
//
// The scheduledRunTimestamp is the campaign's scheduledAt value (not the current
// time), so the key is deterministic across retries. This means:
//   - Same campaign + same recipient + same schedule = same key
//   - Re-scheduling a campaign for a different time = new key (intentional re-send)
// ─────────────────────────────────────────────────────────────────────────────

import crypto from "crypto";
import { redis } from "../config/redis";
import { logger } from "../lib/logger";

const IDEMPOTENCY_TTL_SECONDS = 86400; // 24 hours
const KEY_PREFIX = "idempotency:email:";

/**
 * Generate a deterministic idempotency key.
 */
export function generateIdempotencyKey(
  campaignId: string,
  recipientEmail: string,
  scheduledRunTimestamp: string
): string {
  const raw = `${campaignId}:${recipientEmail}:${scheduledRunTimestamp}`;
  return crypto.createHash("sha256").update(raw).digest("hex");
}

/**
 * Attempt to acquire the idempotency lock for an email send.
 *
 * Returns:
 *   - true  → this is a new send, lock acquired, proceed to SMTP
 *   - false → already sent (or in-progress), skip
 *
 * Uses SET NX (set-if-not-exists) which is atomic in Redis.
 * The TTL ensures cleanup even if the email row never makes it to Postgres.
 */
export async function acquireIdempotencyLock(
  idempotencyKey: string
): Promise<boolean> {
  const redisKey = `${KEY_PREFIX}${idempotencyKey}`;

  // SET key value NX EX ttl → returns "OK" if set, null if key already exists
  const result = await redis.set(
    redisKey,
    Date.now().toString(),
    "EX",
    IDEMPOTENCY_TTL_SECONDS,
    "NX"
  );

  if (result === null) {
    logger.info(
      { idempotencyKey },
      "Idempotency check: duplicate detected, skipping send"
    );
    return false;
  }

  return true;
}

/**
 * Release the idempotency lock. Called only if the SMTP send fails and we
 * want to allow a retry. If we don't release, the job will be skipped on
 * retry (which is the safer default for transient failures).
 *
 * IMPORTANT: Only call this for retriable errors (network timeout, etc.),
 * NOT for permanent failures (invalid recipient, auth error).
 */
export async function releaseIdempotencyLock(
  idempotencyKey: string
): Promise<void> {
  const redisKey = `${KEY_PREFIX}${idempotencyKey}`;
  await redis.del(redisKey);
  logger.debug({ idempotencyKey }, "Idempotency lock released for retry");
}

/**
 * Check if an idempotency key has already been claimed (read-only).
 * Used for debugging / dashboard display.
 */
export async function isAlreadySent(
  idempotencyKey: string
): Promise<boolean> {
  const redisKey = `${KEY_PREFIX}${idempotencyKey}`;
  const exists = await redis.exists(redisKey);
  return exists === 1;
}
