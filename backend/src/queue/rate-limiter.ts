// ─────────────────────────────────────────────────────────────────────────────
// Per-Sender Rate Limiter — Fixed Hourly Window
// ─────────────────────────────────────────────────────────────────────────────
//
// WHY FIXED WINDOW?
// ─────────────────
// We use a fixed hourly window (top-of-hour boundaries) rather than a sliding
// window for three reasons:
//
//   1. Predictable "retry after" timestamp — when a sender hits the limit, we
//      know exactly when the next window starts: the next hour boundary. This
//      gives us a clean delay value for re-queuing the BullMQ job.
//
//   2. Atomic and fast — a single INCR + conditional EXPIRE in Redis. No sorted
//      sets, no Lua scripts, no ZRANGEBYSCORE cleanup.
//
//   3. Good enough for email scheduling — we're not building a real-time API
//      rate limiter where burst-at-boundary is a concern. Emails are inherently
//      batchy and the window granularity (1 hour) is coarse enough that the
//      boundary burst problem is negligible.
//
// TRADE-OFF: A sender could theoretically send 2× their limit across a window
// boundary (e.g., 50 at 12:59 and 50 at 13:00). For an email scheduler this
// is acceptable and we document it as a known trade-off.
//
// HOW IT WORKS
// ────────────
// Redis key:  ratelimit:sender:{senderId}:{hourSlot}
//   where hourSlot = Math.floor(Date.now() / 3_600_000)
//
// On each call to `consume()`:
//   1. INCR the key
//   2. If this is the first increment (count === 1), set EXPIRE = 3600
//   3. If count <= maxPerHour → return { allowed: true }
//   4. If count > maxPerHour → calculate ms until next hour window start,
//      return { allowed: false, retryAfterMs, nextWindowStart }
//
// The caller (worker) uses retryAfterMs to re-delay the BullMQ job.
// ─────────────────────────────────────────────────────────────────────────────

import { redis } from "../config/redis";
import { logger } from "../lib/logger";

const HOUR_MS = 3_600_000;

export interface RateLimitResult {
  allowed: boolean;
  currentCount: number;
  maxPerHour: number;
  /** Milliseconds until the next window opens. Only set when allowed=false. */
  retryAfterMs?: number;
  /** Epoch ms of the next window start. Only set when allowed=false. */
  nextWindowStart?: number;
}

/**
 * Attempt to consume one unit of a sender's hourly rate limit.
 *
 * This is the hot path — called for every email job. It must be:
 *   - Non-blocking (no locks, no Lua scripts, just INCR)
 *   - Fast (single Redis round-trip via pipeline)
 *   - Safe under concurrency (INCR is atomic in Redis)
 */
export async function consumeRateLimit(
  senderId: string,
  maxPerHour: number
): Promise<RateLimitResult> {
  const now = Date.now();
  const hourSlot = Math.floor(now / HOUR_MS);
  const key = `ratelimit:sender:${senderId}:${hourSlot}`;

  // Atomic increment. If the key doesn't exist, Redis creates it with value 1.
  const currentCount = await redis.incr(key);

  // Set TTL on first increment so the key auto-expires after the window.
  // Using EXPIRE (not EXPIREAT) because the key should live for at most 1 hour
  // from creation, and the hour slot boundary naturally aligns.
  if (currentCount === 1) {
    await redis.expire(key, 3600);
  }

  if (currentCount <= maxPerHour) {
    return {
      allowed: true,
      currentCount,
      maxPerHour,
    };
  }

  // Rate limited — calculate when the next window opens.
  // Next window starts at (hourSlot + 1) * HOUR_MS.
  const nextWindowStart = (hourSlot + 1) * HOUR_MS;
  const retryAfterMs = nextWindowStart - now;

  logger.warn(
    {
      senderId,
      currentCount,
      maxPerHour,
      retryAfterMs,
      nextWindowStart: new Date(nextWindowStart).toISOString(),
    },
    `Rate limit reached for sender ${senderId}: ${currentCount}/${maxPerHour} this hour`
  );

  // Decrement back since we didn't actually send — we "un-consume" the token.
  // This prevents the counter from inflating when jobs get re-queued.
  await redis.decr(key);

  return {
    allowed: false,
    currentCount: currentCount - 1,
    maxPerHour,
    retryAfterMs,
    nextWindowStart,
  };
}

/**
 * Read the current count for a sender without consuming a token.
 * Used by the dashboard to show rate limit status.
 */
export async function getRateLimitStatus(
  senderId: string,
  maxPerHour: number
): Promise<{ currentCount: number; maxPerHour: number; remaining: number }> {
  const hourSlot = Math.floor(Date.now() / HOUR_MS);
  const key = `ratelimit:sender:${senderId}:${hourSlot}`;
  const count = parseInt((await redis.get(key)) ?? "0", 10);

  return {
    currentCount: count,
    maxPerHour,
    remaining: Math.max(0, maxPerHour - count),
  };
}
