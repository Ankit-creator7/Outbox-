// ─────────────────────────────────────────────────────────────────────────────
// Email Queue — BullMQ Queue Definition and Job Producers
// ─────────────────────────────────────────────────────────────────────────────
//
// This module defines the queue and exposes producer functions. The worker
// (email.worker.ts) is in a separate file so it can run as an independent
// process (important for production — workers should be separate from the
// API server so a worker crash doesn't take down the API).
//
// QUEUE DESIGN
// ────────────
// We use a SINGLE queue "email-send" for all senders. Per-sender rate limiting
// is enforced at the worker level, not the queue level. This is intentional:
//
//   - One queue = one set of BullMQ monitoring dashboards
//   - Per-sender queues would create O(senders) queues, each needing separate
//     monitoring, and make it harder to reason about global throughput
//   - The worker's rate-limit check is O(1) (Redis INCR), so checking per-job
//     is cheap and doesn't block other senders
//
// JOB OPTIONS
// ───────────
//   - removeOnComplete: keep last 1000 for dashboard visibility
//   - removeOnFail: keep last 5000 for debugging
//   - attempts: 3 with exponential backoff for transient SMTP failures
//   - backoff: exponential, 30s base (30s → 60s → 120s)
// ─────────────────────────────────────────────────────────────────────────────

import { Queue, type JobsOptions } from "bullmq";
import { createRedisConnection } from "../config/redis";
import { logger } from "../lib/logger";

// ─── Job Data Types ─────────────────────────────────────────────────────────

export interface EmailJobData {
  emailId: string;          // Postgres email row ID
  campaignId: string;
  senderId: string;
  userId: string;
  recipientEmail: string;
  recipientName: string | null;
  subject: string;
  body: string;
  idempotencyKey: string;
  // SMTP credentials (from sender config)
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  smtpPass: string;
  // Sender metadata
  senderEmail: string;
  senderDisplayName: string;
  maxEmailsPerHour: number;
  // Scheduling
  scheduledAt: string;      // ISO 8601
}

// ─── Queue Instance ─────────────────────────────────────────────────────────

export const emailQueue = new Queue<EmailJobData>("email-send", {
  connection: createRedisConnection(),
  defaultJobOptions: {
    removeOnComplete: { count: 1000 },
    removeOnFail: { count: 5000 },
    attempts: 3,
    backoff: {
      type: "exponential",
      delay: 30_000, // 30 seconds base
    },
  },
});

// ─── Producer Functions ─────────────────────────────────────────────────────

/**
 * Enqueue a single email job. If scheduledAt is in the future, the job is
 * created as a BullMQ "delayed" job — it sits in Redis until the delay
 * elapses, then gets moved to the waiting list for processing.
 *
 * This is how we achieve "Zero Cron Jobs" — all scheduling is through
 * BullMQ's native delay mechanism, which is persisted in Redis.
 */
export async function enqueueEmail(
  data: EmailJobData,
  opts?: Partial<JobsOptions>
): Promise<string> {
  const now = Date.now();
  const scheduledMs = new Date(data.scheduledAt).getTime();
  const delay = Math.max(0, scheduledMs - now);

  const job = await emailQueue.add("send-email", data, {
    ...opts,
    delay,
    // Job ID = email row ID for deduplication at the queue level.
    // If we try to add a job with the same ID, BullMQ ignores it.
    jobId: data.emailId,
  });

  logger.info(
    {
      jobId: job.id,
      emailId: data.emailId,
      recipientEmail: data.recipientEmail,
      delay,
      scheduledAt: data.scheduledAt,
    },
    `Enqueued email job${delay > 0 ? ` (delayed ${Math.round(delay / 1000)}s)` : ""}`
  );

  return job.id!;
}

/**
 * Fan-out: enqueue all emails for a campaign in bulk.
 * BullMQ's addBulk is atomic and significantly faster than individual adds.
 */
export async function enqueueCampaignEmails(
  emails: EmailJobData[]
): Promise<string[]> {
  const now = Date.now();

  const jobs = emails.map((data) => {
    const scheduledMs = new Date(data.scheduledAt).getTime();
    const delay = Math.max(0, scheduledMs - now);

    return {
      name: "send-email",
      data,
      opts: {
        delay,
        jobId: data.emailId,
      },
    };
  });

  const results = await emailQueue.addBulk(jobs);

  logger.info(
    {
      campaignId: emails[0]?.campaignId,
      count: results.length,
    },
    `Enqueued ${results.length} email jobs for campaign`
  );

  return results.map((r) => r.id!);
}
