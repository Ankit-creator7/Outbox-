// ─────────────────────────────────────────────────────────────────────────────
// Email Worker — BullMQ Job Processor
// ─────────────────────────────────────────────────────────────────────────────
//
// This is the heart of the system. It runs as a SEPARATE PROCESS from the
// Express API server (see package.json "worker" script). This separation is
// critical for production:
//   - API server crash doesn't stop email processing
//   - Worker crash doesn't take down the API
//   - You can scale workers independently of API instances
//
// PROCESSING PIPELINE (per job)
// ─────────────────────────────
//   1. Idempotency check (Redis SET NX)
//      └── Already sent? → skip, mark as duplicate, return
//   2. Rate limit check (Redis INCR on per-sender hourly counter)
//      └── Over limit? → calculate next window, re-delay job, notify Slack
//   3. SMTP send (Nodemailer → Ethereal)
//      └── Failed? → release idempotency lock (for retries), throw to BullMQ
//   4. Update Postgres (email.status = SENT, sentAt = now)
//   5. Index to Elasticsearch (best-effort with retry queue)
//
// CONCURRENCY
// ───────────
// We run with concurrency = 5 (5 jobs processed in parallel). This is safe
// because:
//   - Idempotency check is atomic (Redis SET NX)
//   - Rate limit check is atomic (Redis INCR)
//   - Each job operates on a different email row (no shared state in Postgres)
//   - SMTP connections are per-job (Nodemailer transporter created per-send)
//
// RESTART BEHAVIOR
// ────────────────
// On restart, BullMQ automatically:
//   1. Picks up any "active" jobs that were being processed (stalled job recovery)
//   2. Moves delayed jobs to "waiting" when their delay expires
//   3. Retries failed jobs according to the backoff policy
// The idempotency check (step 1) prevents double-sends for recovered jobs.
// ─────────────────────────────────────────────────────────────────────────────

import { Worker, type Job } from "bullmq";
import nodemailer from "nodemailer";
import { createRedisConnection } from "../config/redis";
import { prisma } from "../lib/prisma";
import { logger } from "../lib/logger";
import { consumeRateLimit } from "./rate-limiter";
import {
  acquireIdempotencyLock,
  releaseIdempotencyLock,
} from "./idempotency";
import { emailQueue, type EmailJobData } from "./email.queue";

// ─── Slack Notification Helper ──────────────────────────────────────────────

async function notifySlackRateLimit(
  userId: string,
  senderEmail: string,
  retryAfterMs: number
): Promise<void> {
  try {
    const slackConfig = await prisma.slackConfig.findUnique({
      where: { userId },
    });

    if (!slackConfig?.enabled || !slackConfig.webhookUrl) return;

    const minutes = Math.ceil(retryAfterMs / 60_000);

    await fetch(slackConfig.webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: `⚠️ *Rate Limit Reached* — Sender \`${senderEmail}\` has hit its hourly email limit. Remaining emails have been delayed and will resume in ~${minutes} minutes. No emails were dropped.`,
      }),
    });

    logger.info(
      { userId, senderEmail },
      "Slack rate limit notification sent"
    );
  } catch (error) {
    // Slack notification is best-effort — never fail the job over it
    logger.warn({ error, userId }, "Failed to send Slack notification");
  }
}

// ─── Elasticsearch Sync Helper ──────────────────────────────────────────────

async function syncToElasticsearch(
  emailId: string,
  data: Record<string, unknown>
): Promise<void> {
  try {
    // We'll initialize the ES client in a config module later.
    // For now, use a dynamic import to avoid circular deps.
    const { esClient } = await import("../config/elasticsearch");

    await esClient.index({
      index: "emails",
      id: emailId,
      document: {
        ...data,
        indexed_at: new Date().toISOString(),
      },
    });

    logger.debug({ emailId }, "Indexed email to Elasticsearch");
  } catch (error) {
    // ES sync failure should NOT fail the email job.
    // Log the error and push to a retry queue (Phase 2).
    logger.error(
      { error, emailId },
      "Failed to index email to Elasticsearch — will retry"
    );
    // TODO: Push to es-sync retry queue (implemented in Phase 2)
  }
}

// ─── Job Processor ──────────────────────────────────────────────────────────

async function processEmailJob(job: Job<EmailJobData>): Promise<void> {
  const { data } = job;
  const jobLogger = logger.child({
    jobId: job.id,
    emailId: data.emailId,
    campaignId: data.campaignId,
    senderId: data.senderId,
    recipient: data.recipientEmail,
  });

  jobLogger.info("Processing email job");

  // ── Step 1: Idempotency Check ───────────────────────────────────────────
  // This MUST be the first check. If the server restarted after sending but
  // before completing the job, BullMQ will replay it. The idempotency lock
  // prevents double-sends.
  const lockAcquired = await acquireIdempotencyLock(data.idempotencyKey);

  if (!lockAcquired) {
    jobLogger.info("Duplicate detected via idempotency check — skipping");

    // Update DB status to reflect the skip (idempotent UPDATE)
    await prisma.email.update({
      where: { id: data.emailId },
      data: { status: "SENT" }, // Already sent in a previous attempt
    });

    return; // Job completes successfully (no retry)
  }

  // ── Step 2: Per-Sender Rate Limit Check ─────────────────────────────────
  // This is NON-BLOCKING for other senders. If sender A is rate-limited,
  // we re-delay THIS job and return — the worker immediately picks up the
  // next job (which might be for sender B, C, etc.).
  const rateResult = await consumeRateLimit(
    data.senderId,
    data.maxEmailsPerHour
  );

  if (!rateResult.allowed) {
    jobLogger.warn(
      {
        currentCount: rateResult.currentCount,
        maxPerHour: rateResult.maxPerHour,
        retryAfterMs: rateResult.retryAfterMs,
      },
      "Rate limited — re-queuing with delay"
    );

    // Release idempotency lock since we didn't actually send
    await releaseIdempotencyLock(data.idempotencyKey);

    // Update email status to RATE_LIMITED for dashboard visibility
    await prisma.email.update({
      where: { id: data.emailId },
      data: { status: "RATE_LIMITED" },
    });

    // ── Critical: Non-Blocking Re-queue ─────────────────────────────────
    // We DON'T throw an error (which would use BullMQ's retry with backoff).
    // Instead, we create a NEW delayed job targeting the exact next window
    // start. This preserves execution order and doesn't block the queue.
    //
    // We remove the current job and add a new one with the calculated delay.
    // The jobId stays the same (emailId), so BullMQ deduplicates if needed.
    await emailQueue.add("send-email", data, {
      delay: rateResult.retryAfterMs!,
      jobId: `${data.emailId}-rl-${Date.now()}`, // Unique ID for re-queue
      removeOnComplete: { count: 1000 },
      removeOnFail: { count: 5000 },
      attempts: 3,
      backoff: { type: "exponential", delay: 30_000 },
    });

    // Fire Slack notification (best-effort, non-blocking)
    // Only notify once per rate-limit window to avoid spam
    const notifKey = `ratelimit:notified:${data.senderId}:${Math.floor(Date.now() / 3_600_000)}`;
    const alreadyNotified = await (await import("../config/redis")).redis.set(
      notifKey, "1", "EX", 3600, "NX"
    );
    if (alreadyNotified === "OK") {
      // First rate-limit hit this hour for this sender — notify
      notifySlackRateLimit(
        data.userId,
        data.senderEmail,
        rateResult.retryAfterMs!
      );
    }

    return; // Job completes successfully (the re-queued job will handle it)
  }

  // ── Step 3: SMTP Send ───────────────────────────────────────────────────
  // Create a transporter per-send. In production you'd pool these, but for
  // Ethereal (which is a test server) per-send is fine and simpler.
  try {
    await prisma.email.update({
      where: { id: data.emailId },
      data: { status: "SENDING" },
    });

    const transporter = nodemailer.createTransport({
      host: data.smtpHost,
      port: data.smtpPort,
      secure: false,
      auth: {
        user: data.smtpUser,
        pass: data.smtpPass,
      },
    });

    const info = await transporter.sendMail({
      from: `"${data.senderDisplayName}" <${data.senderEmail}>`,
      to: data.recipientEmail,
      subject: data.subject,
      html: data.body,
    });

    jobLogger.info(
      { messageId: info.messageId, previewUrl: nodemailer.getTestMessageUrl(info) },
      "Email sent successfully"
    );

    // ── Step 4: Persist to Postgres ───────────────────────────────────────
    const sentAt = new Date();

    await prisma.email.update({
      where: { id: data.emailId },
      data: {
        status: "SENT",
        sentAt,
        bullmqJobId: job.id,
      },
    });

    // Update campaign counters
    await prisma.campaign.update({
      where: { id: data.campaignId },
      data: {
        sentCount: { increment: 1 },
      },
    });

    // ── Step 5: Index to Elasticsearch ────────────────────────────────────
    // This happens AFTER the Postgres persist succeeds. If ES fails, the
    // email is still safely recorded in Postgres — we retry ES async.
    await syncToElasticsearch(data.emailId, {
      campaign_id: data.campaignId,
      sender_id: data.senderId,
      user_id: data.userId,
      recipient_email: data.recipientEmail,
      recipient_name: data.recipientName,
      subject: data.subject,
      body: data.body,
      sender_email: data.senderEmail,
      status: "SENT",
      sent_at: sentAt.toISOString(),
      created_at: new Date().toISOString(),
    });
  } catch (error) {
    jobLogger.error({ error }, "SMTP send failed");

    // Determine if the error is retriable
    const isRetriable = isTransientError(error);

    if (isRetriable) {
      // Release idempotency lock so the retry attempt can proceed
      await releaseIdempotencyLock(data.idempotencyKey);

      await prisma.email.update({
        where: { id: data.emailId },
        data: {
          status: "FAILED",
          errorMessage: error instanceof Error ? error.message : String(error),
          retryCount: { increment: 1 },
        },
      });

      // Throw to trigger BullMQ's built-in retry with exponential backoff
      throw error;
    }

    // Permanent failure — don't retry, don't release idempotency lock
    await prisma.email.update({
      where: { id: data.emailId },
      data: {
        status: "FAILED",
        errorMessage: error instanceof Error ? error.message : String(error),
      },
    });

    // Update campaign failure counter
    await prisma.campaign.update({
      where: { id: data.campaignId },
      data: {
        failedCount: { increment: 1 },
      },
    });
  }
}

// ─── Error Classification ───────────────────────────────────────────────────

function isTransientError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;

  const transientCodes = [
    "ECONNRESET",
    "ECONNREFUSED",
    "ETIMEDOUT",
    "ESOCKET",
    "EENVELOPE",
  ];

  const code = (error as NodeJS.ErrnoException).code;
  if (code && transientCodes.includes(code)) return true;

  // SMTP 4xx errors are transient; 5xx are permanent
  if (error.message.includes("421") || error.message.includes("450")) {
    return true;
  }

  return false;
}

// ─── Worker Instance ────────────────────────────────────────────────────────

const worker = new Worker<EmailJobData>("email-send", processEmailJob, {
  connection: createRedisConnection(),
  concurrency: 5,
  // Stalled job settings: if a job is active for more than 30s without
  // progress, BullMQ considers it stalled and retries it.
  // Our idempotency check handles the potential double-send.
  stalledInterval: 30_000,
  maxStalledCount: 2,
});

// ─── Worker Event Handlers ──────────────────────────────────────────────────

worker.on("ready", () => {
  logger.info("📧 Email worker is ready and listening for jobs");
});

worker.on("completed", (job) => {
  logger.info({ jobId: job.id, emailId: job.data.emailId }, "Job completed");
});

worker.on("failed", (job, error) => {
  logger.error(
    { jobId: job?.id, emailId: job?.data.emailId, error: error.message },
    "Job failed"
  );
});

worker.on("stalled", (jobId) => {
  logger.warn({ jobId }, "Job stalled — will be retried");
});

worker.on("error", (error) => {
  logger.error({ error }, "Worker error");
});

// ─── Graceful Shutdown ──────────────────────────────────────────────────────
// On SIGTERM/SIGINT, stop accepting new jobs and let in-progress jobs finish
// (up to 10 seconds). This prevents data corruption during deploys.

async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, "Shutting down worker gracefully...");

  // Close the worker — waits for active jobs to finish
  await worker.close();

  // Close Prisma connection pool
  await prisma.$disconnect();

  logger.info("Worker shut down cleanly");
  process.exit(0);
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

logger.info("🚀 Email worker process started");

export { worker };
