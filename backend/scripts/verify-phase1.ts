// ─────────────────────────────────────────────────────────────────────────────
// Phase 1 Verification Script
// ─────────────────────────────────────────────────────────────────────────────
// Run: npx tsx scripts/verify-phase1.ts
//
// Prerequisites:
//   1. Docker containers running: docker-compose up -d
//   2. Prisma schema pushed: npx prisma db push
//   3. .env file configured (copy from .env.example)
//
// This script tests every Phase 1 module against real Postgres and Redis.
// Each test is isolated and cleans up after itself.
// ─────────────────────────────────────────────────────────────────────────────

import { prisma } from "../src/lib/prisma";
import { redis, createRedisConnection } from "../src/config/redis";
import { logger } from "../src/lib/logger";
import { consumeRateLimit, getRateLimitStatus } from "../src/queue/rate-limiter";
import {
  generateIdempotencyKey,
  acquireIdempotencyLock,
  releaseIdempotencyLock,
  isAlreadySent,
} from "../src/queue/idempotency";
import { emailQueue, enqueueEmail, type EmailJobData } from "../src/queue/email.queue";

// ─── Test Helpers ───────────────────────────────────────────────────────────

let passed = 0;
let failed = 0;

function assert(condition: boolean, testName: string, detail?: string): void {
  if (condition) {
    console.log(`  ✅ PASS: ${testName}`);
    passed++;
  } else {
    console.log(`  ❌ FAIL: ${testName}${detail ? ` — ${detail}` : ""}`);
    failed++;
  }
}

async function cleanupTestData(): Promise<void> {
  // Delete test data in correct order (FK constraints)
  await prisma.attachment.deleteMany({ where: { email: { campaign: { name: { startsWith: "TEST_" } } } } });
  await prisma.email.deleteMany({ where: { campaign: { name: { startsWith: "TEST_" } } } });
  await prisma.campaign.deleteMany({ where: { name: { startsWith: "TEST_" } } });
  await prisma.sender.deleteMany({ where: { email: { startsWith: "test-" } } });
  await prisma.slackConfig.deleteMany({ where: { user: { email: { startsWith: "test-" } } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: "test-" } } });

  // Clean Redis test keys
  const keys = await redis.keys("ratelimit:sender:test-*");
  const idempKeys = await redis.keys("idempotency:email:test-*");
  const allKeys = [...keys, ...idempKeys];
  if (allKeys.length > 0) await redis.del(...allKeys);
}

// ─── Test Suite 1: Database Connection & Schema ─────────────────────────────

async function testDatabaseSchema(): Promise<void> {
  console.log("\n═══ TEST 1: Database Connection & Schema ═══");

  // 1.1 — Connection works
  try {
    await prisma.$queryRaw`SELECT 1 AS ok`;
    assert(true, "Postgres connection established");
  } catch (e) {
    assert(false, "Postgres connection", (e as Error).message);
    return; // No point continuing if DB is down
  }

  // 1.2 — All tables exist
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public'
  `;
  const tableNames = tables.map((t) => t.tablename);

  for (const expected of ["users", "senders", "campaigns", "emails", "slack_configs", "attachments"]) {
    assert(tableNames.includes(expected), `Table '${expected}' exists`);
  }

  // 1.3 — Create a test user (Google OAuth model)
  const user = await prisma.user.create({
    data: {
      googleId: "test-google-id-12345",
      email: "test-oliver@example.com",
      name: "Test Oliver Brown",
      avatarUrl: "https://example.com/avatar.jpg",
    },
  });
  assert(user.id !== undefined, "User created with UUID");
  assert(user.googleId === "test-google-id-12345", "User googleId persisted");

  // 1.4 — Create a test sender linked to user
  const sender = await prisma.sender.create({
    data: {
      userId: user.id,
      email: "test-sender@ethereal.email",
      displayName: "Test Sender",
      smtpHost: "smtp.ethereal.email",
      smtpPort: 587,
      smtpUser: "test-smtp-user",
      smtpPass: "test-smtp-pass",
      maxEmailsPerHour: 5, // Low limit for testing
    },
  });
  assert(sender.maxEmailsPerHour === 5, "Sender created with custom rate limit (5/hr)");

  // 1.5 — Create a campaign with delayBetweenEmails (new Figma field)
  const campaign = await prisma.campaign.create({
    data: {
      userId: user.id,
      senderId: sender.id,
      name: "TEST_Campaign_Phase1",
      subjectTemplate: "Hello {{firstName}}",
      bodyTemplate: "<p>Hi {{firstName}}, welcome to {{company}}!</p>",
      status: "SCHEDULED",
      scheduledAt: new Date(Date.now() + 3600_000), // 1 hour from now
      delayBetweenEmails: 30, // 30 seconds between sends
      totalRecipients: 2,
    },
  });
  assert(campaign.delayBetweenEmails === 30, "Campaign delayBetweenEmails field persisted");
  assert(campaign.status === "SCHEDULED", "Campaign status is SCHEDULED");

  // 1.6 — Create email rows with idempotency keys
  const idempotencyKey1 = generateIdempotencyKey(
    campaign.id,
    "recipient1@test.com",
    campaign.scheduledAt!.toISOString()
  );
  const idempotencyKey2 = generateIdempotencyKey(
    campaign.id,
    "recipient2@test.com",
    campaign.scheduledAt!.toISOString()
  );

  const email1 = await prisma.email.create({
    data: {
      campaignId: campaign.id,
      senderId: sender.id,
      recipientEmail: "recipient1@test.com",
      recipientName: "John Smith",
      subject: "Hello John",
      body: "<p>Hi John, welcome to Acme!</p>",
      idempotencyKey: idempotencyKey1,
    },
  });
  assert(email1.status === "PENDING", "Email created with PENDING status");

  // 1.7 — Idempotency key uniqueness constraint
  let duplicateRejected = false;
  try {
    await prisma.email.create({
      data: {
        campaignId: campaign.id,
        senderId: sender.id,
        recipientEmail: "recipient1@test.com",
        recipientName: "John Smith DUPLICATE",
        subject: "Duplicate",
        body: "Duplicate",
        idempotencyKey: idempotencyKey1, // Same key — should fail!
      },
    });
  } catch (e) {
    duplicateRejected = true;
  }
  assert(duplicateRejected, "Postgres UNIQUE constraint rejects duplicate idempotency_key");

  // 1.8 — Sender email uniqueness per user
  let duplicateSenderRejected = false;
  try {
    await prisma.sender.create({
      data: {
        userId: user.id,
        email: "test-sender@ethereal.email", // Same email, same user
        displayName: "Duplicate Sender",
        smtpUser: "dup",
        smtpPass: "dup",
      },
    });
  } catch (e) {
    duplicateSenderRejected = true;
  }
  assert(duplicateSenderRejected, "Unique constraint rejects same sender email for same user");

  // 1.9 — Cascade delete: deleting user should cascade to sender, campaign, email
  await prisma.user.delete({ where: { id: user.id } });
  const orphanedSenders = await prisma.sender.findMany({ where: { userId: user.id } });
  const orphanedCampaigns = await prisma.campaign.findMany({ where: { userId: user.id } });
  const orphanedEmails = await prisma.email.findMany({ where: { campaignId: campaign.id } });
  assert(orphanedSenders.length === 0, "Cascade delete removed senders");
  assert(orphanedCampaigns.length === 0, "Cascade delete removed campaigns");
  assert(orphanedEmails.length === 0, "Cascade delete removed emails");
}

// ─── Test Suite 2: Redis Connection ─────────────────────────────────────────

async function testRedisConnection(): Promise<void> {
  console.log("\n═══ TEST 2: Redis Connection ═══");

  // 2.1 — Shared client works
  try {
    await redis.ping();
    assert(true, "Redis shared client connected (PING → PONG)");
  } catch (e) {
    assert(false, "Redis connection", (e as Error).message);
    return;
  }

  // 2.2 — Factory creates independent connections
  const conn1 = createRedisConnection();
  const conn2 = createRedisConnection();
  const pong1 = await conn1.ping();
  const pong2 = await conn2.ping();
  assert(pong1 === "PONG" && pong2 === "PONG", "Factory creates working connections");
  assert(conn1 !== conn2, "Factory returns distinct instances (BullMQ requirement)");
  await conn1.quit();
  await conn2.quit();
}

// ─── Test Suite 3: Rate Limiter ─────────────────────────────────────────────

async function testRateLimiter(): Promise<void> {
  console.log("\n═══ TEST 3: Per-Sender Rate Limiter ═══");

  const testSenderId = "test-sender-ratelimit-" + Date.now();
  const maxPerHour = 3; // Very low for testing

  // Clean up any existing keys
  const hourSlot = Math.floor(Date.now() / 3_600_000);
  await redis.del(`ratelimit:sender:${testSenderId}:${hourSlot}`);

  // 3.1 — First 3 calls should succeed
  const r1 = await consumeRateLimit(testSenderId, maxPerHour);
  assert(r1.allowed === true && r1.currentCount === 1, "Rate limit: 1/3 allowed");

  const r2 = await consumeRateLimit(testSenderId, maxPerHour);
  assert(r2.allowed === true && r2.currentCount === 2, "Rate limit: 2/3 allowed");

  const r3 = await consumeRateLimit(testSenderId, maxPerHour);
  assert(r3.allowed === true && r3.currentCount === 3, "Rate limit: 3/3 allowed (at limit)");

  // 3.2 — 4th call should be rejected
  const r4 = await consumeRateLimit(testSenderId, maxPerHour);
  assert(r4.allowed === false, "Rate limit: 4th call rejected");
  assert(r4.retryAfterMs !== undefined && r4.retryAfterMs > 0, "Rate limit: retryAfterMs provided");
  assert(r4.nextWindowStart !== undefined, "Rate limit: nextWindowStart provided");

  // 3.3 — Counter should NOT inflate after rejection (we decrement on reject)
  const counterRaw = await redis.get(`ratelimit:sender:${testSenderId}:${hourSlot}`);
  const counterValue = parseInt(counterRaw ?? "0", 10);
  assert(counterValue === 3, `Rate limit counter stays at 3 after rejection (actual: ${counterValue})`);

  // 3.4 — getRateLimitStatus (read-only) returns correct values
  const status = await getRateLimitStatus(testSenderId, maxPerHour);
  assert(status.currentCount === 3, "getRateLimitStatus: currentCount = 3");
  assert(status.remaining === 0, "getRateLimitStatus: remaining = 0");
  assert(status.maxPerHour === 3, "getRateLimitStatus: maxPerHour = 3");

  // 3.5 — Different sender is NOT affected (isolation)
  const otherSenderId = "test-sender-ratelimit-other-" + Date.now();
  const rOther = await consumeRateLimit(otherSenderId, maxPerHour);
  assert(rOther.allowed === true && rOther.currentCount === 1, "Different sender is NOT rate limited (isolation)");

  // 3.6 — Verify Redis key has a TTL set
  const ttl = await redis.ttl(`ratelimit:sender:${testSenderId}:${hourSlot}`);
  assert(ttl > 0 && ttl <= 3600, `Redis key has TTL (${ttl}s, should be ≤3600)`);

  // Cleanup
  await redis.del(`ratelimit:sender:${testSenderId}:${hourSlot}`);
  await redis.del(`ratelimit:sender:${otherSenderId}:${hourSlot}`);
}

// ─── Test Suite 4: Idempotency Guard ────────────────────────────────────────

async function testIdempotency(): Promise<void> {
  console.log("\n═══ TEST 4: Idempotency Guard ═══");

  const campaignId = "test-campaign-" + Date.now();
  const recipientEmail = "john@example.com";
  const scheduledAt = "2026-10-17T18:00:00.000Z";

  // 4.1 — Key generation is deterministic
  const key1 = generateIdempotencyKey(campaignId, recipientEmail, scheduledAt);
  const key2 = generateIdempotencyKey(campaignId, recipientEmail, scheduledAt);
  assert(key1 === key2, "Idempotency key is deterministic (same inputs → same hash)");
  assert(key1.length === 64, `Key is SHA-256 hex (64 chars, got ${key1.length})`);

  // 4.2 — Different inputs produce different keys
  const key3 = generateIdempotencyKey(campaignId, "different@example.com", scheduledAt);
  assert(key1 !== key3, "Different recipient → different key");

  const key4 = generateIdempotencyKey(campaignId, recipientEmail, "2026-10-18T18:00:00.000Z");
  assert(key1 !== key4, "Different schedule time → different key (re-schedule = new send)");

  // Clean up before test
  await redis.del(`idempotency:email:${key1}`);

  // 4.3 — First acquire succeeds
  const firstAcquire = await acquireIdempotencyLock(key1);
  assert(firstAcquire === true, "First acquireIdempotencyLock returns true (new send)");

  // 4.4 — Second acquire fails (duplicate detection)
  const secondAcquire = await acquireIdempotencyLock(key1);
  assert(secondAcquire === false, "Second acquireIdempotencyLock returns false (duplicate!)");

  // 4.5 — isAlreadySent confirms the key exists
  const alreadySent = await isAlreadySent(key1);
  assert(alreadySent === true, "isAlreadySent returns true after acquire");

  // 4.6 — Release allows re-acquire (for retriable errors)
  await releaseIdempotencyLock(key1);
  const afterRelease = await isAlreadySent(key1);
  assert(afterRelease === false, "After release, isAlreadySent returns false");

  const reAcquire = await acquireIdempotencyLock(key1);
  assert(reAcquire === true, "After release, re-acquire succeeds (retry path)");

  // 4.7 — Verify Redis key has TTL (24 hours)
  const ttl = await redis.ttl(`idempotency:email:${key1}`);
  assert(ttl > 86000 && ttl <= 86400, `Idempotency key TTL is ~24h (${ttl}s)`);

  // Cleanup
  await redis.del(`idempotency:email:${key1}`);
}

// ─── Test Suite 5: BullMQ Queue ─────────────────────────────────────────────

async function testEmailQueue(): Promise<void> {
  console.log("\n═══ TEST 5: BullMQ Email Queue ═══");

  const testJobData: EmailJobData = {
    emailId: "test-email-" + Date.now(),
    campaignId: "test-campaign-001",
    senderId: "test-sender-001",
    userId: "test-user-001",
    recipientEmail: "recipient@test.com",
    recipientName: "Test Recipient",
    subject: "Test Subject",
    body: "<p>Test body</p>",
    idempotencyKey: "test-idempotency-key-" + Date.now(),
    smtpHost: "smtp.ethereal.email",
    smtpPort: 587,
    smtpUser: "test-user",
    smtpPass: "test-pass",
    senderEmail: "sender@test.com",
    senderDisplayName: "Test Sender",
    maxEmailsPerHour: 50,
    scheduledAt: new Date(Date.now() + 60_000).toISOString(), // 1 min from now
  };

  // 5.1 — Enqueue a single delayed job
  const jobId = await enqueueEmail(testJobData);
  assert(typeof jobId === "string" && jobId.length > 0, "enqueueEmail returns a job ID");

  // 5.2 — Job exists in queue with correct state
  const job = await emailQueue.getJob(testJobData.emailId);
  assert(job !== undefined, "Job retrievable by emailId");

  if (job) {
    const state = await job.getState();
    assert(state === "delayed", `Job state is 'delayed' (got '${state}')`);
    assert(job.data.recipientEmail === "recipient@test.com", "Job data preserved correctly");
    assert(job.data.maxEmailsPerHour === 50, "Job rate limit config preserved");

    // 5.3 — Job delay is approximately correct (should be ~60s)
    assert(
      job.delay !== undefined && job.delay > 50_000 && job.delay < 70_000,
      `Job delay is ~60s (got ${Math.round((job.delay ?? 0) / 1000)}s)`
    );
  }

  // 5.4 — Job with past scheduledAt has delay = 0 (immediate)
  const immediateData: EmailJobData = {
    ...testJobData,
    emailId: "test-email-immediate-" + Date.now(),
    idempotencyKey: "test-idem-immediate-" + Date.now(),
    scheduledAt: new Date(Date.now() - 10_000).toISOString(), // 10 seconds ago
  };
  await enqueueEmail(immediateData);
  const immediateJob = await emailQueue.getJob(immediateData.emailId);
  if (immediateJob) {
    assert(
      immediateJob.delay === 0,
      `Past scheduledAt → delay = 0 (got ${immediateJob.delay})`
    );
  }

  // 5.5 — Duplicate jobId is handled (BullMQ ignores duplicate job IDs)
  // Try to enqueue the same emailId again
  const dupJobId = await enqueueEmail(testJobData);
  const allJobs = await emailQueue.getJobs(["delayed", "waiting"]);
  const matchingJobs = allJobs.filter((j) => j.data.emailId === testJobData.emailId);
  assert(matchingJobs.length === 1, `Duplicate jobId deduped (found ${matchingJobs.length} job)`);

  // Cleanup: drain the test jobs
  await emailQueue.obliterate({ force: true });
  console.log("  🧹 Queue cleaned up");
}

// ─── Test Suite 6: Elasticsearch Connection ─────────────────────────────────

async function testElasticsearch(): Promise<void> {
  console.log("\n═══ TEST 6: Elasticsearch Connection ═══");

  try {
    const { esClient, initializeElasticsearchIndex } = await import("../src/config/elasticsearch");

    // 6.1 — Connection works
    const health = await esClient.cluster.health();
    assert(
      health.status === "green" || health.status === "yellow",
      `ES cluster health: ${health.status}`
    );

    // 6.2 — Index initialization is idempotent
    await initializeElasticsearchIndex();
    await initializeElasticsearchIndex(); // Second call should not error
    assert(true, "initializeElasticsearchIndex is idempotent (safe to call twice)");

    // 6.3 — Index exists with correct mappings
    const indexExists = await esClient.indices.exists({ index: "emails" });
    assert(indexExists === true, "Elasticsearch 'emails' index exists");

    if (indexExists) {
      const mapping = await esClient.indices.getMapping({ index: "emails" });
      const props = (mapping as any).emails?.mappings?.properties;
      assert(props?.recipient_email?.type === "keyword", "recipient_email mapped as keyword");
      assert(props?.subject?.type === "text", "subject mapped as text (full-text searchable)");
      assert(props?.sent_at?.type === "date", "sent_at mapped as date");
    }
  } catch (e) {
    const msg = (e as Error).message;
    if (msg.includes("ECONNREFUSED")) {
      console.log("  ⚠️  SKIP: Elasticsearch not running (this is OK if you haven't started Docker yet)");
    } else {
      assert(false, "Elasticsearch connection", msg);
    }
  }
}

// ─── Main ───────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  console.log("╔══════════════════════════════════════════════════════════════╗");
  console.log("║          OUTBOX — Phase 1 Verification Suite                ║");
  console.log("╚══════════════════════════════════════════════════════════════╝");
  console.log(`\nTimestamp: ${new Date().toISOString()}`);
  console.log("Testing against: Postgres, Redis, Elasticsearch\n");

  try {
    await cleanupTestData();

    await testDatabaseSchema();
    await testRedisConnection();
    await testRateLimiter();
    await testIdempotency();
    await testEmailQueue();
    await testElasticsearch();

    await cleanupTestData();
  } catch (e) {
    console.error("\n💥 Unexpected error:", e);
    failed++;
  } finally {
    // Print summary
    const total = passed + failed;
    console.log("\n╔══════════════════════════════════════════════════════════════╗");
    console.log(`║  Results: ${passed}/${total} passed, ${failed} failed${" ".repeat(Math.max(0, 33 - `${passed}/${total} passed, ${failed} failed`.length))}║`);
    console.log("╚══════════════════════════════════════════════════════════════╝");

    if (failed > 0) {
      console.log("\n⚠️  Some tests failed. Fix the issues above before proceeding to Phase 2.\n");
    } else {
      console.log("\n🎉 All tests passed! Phase 1 is verified. Ready for Phase 2.\n");
    }

    // Cleanup connections
    await prisma.$disconnect();
    await redis.quit();
    await emailQueue.close();
    process.exit(failed > 0 ? 1 : 0);
  }
}

main();
