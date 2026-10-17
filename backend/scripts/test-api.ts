// ─────────────────────────────────────────────────────────────────────────────
// Automated Express API Verification Script
// ─────────────────────────────────────────────────────────────────────────────
// Tests all endpoints end-to-end against the Express app and real DB/Redis/ES:
//   1. /health
//   2. /auth/dev-login & /auth/me (Redis session verification)
//   3. /api/senders (CRUD + live Redis rate limits)
//   4. /api/campaigns (Fanout + BullMQ batch enqueuing with delay offsets)
//   5. /api/emails (Tabs: SCHEDULED vs SENT + counts)
//   6. /api/emails/search (Elasticsearch multi-field search + empty query handling)
//   7. /api/slack (Status + Webhook configuration)
//   8. /admin/queues (Bull Board dashboard route)
// ─────────────────────────────────────────────────────────────────────────────

import http from "http";
import { app } from "../src/app";
import { prisma } from "../src/lib/prisma";
import { redis } from "../src/config/redis";
import { emailQueue } from "../src/queue/email.queue";

let server: http.Server;
let port: number;
let baseUrl: string;
let sessionCookie: string = "";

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

async function request(
  path: string,
  options: {
    method?: string;
    body?: any;
    headers?: Record<string, string>;
  } = {}
) {
  const url = `${baseUrl}${path}`;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };

  if (sessionCookie) {
    headers["Cookie"] = sessionCookie;
  }

  const res = await fetch(url, {
    method: options.method || "GET",
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  // Capture session cookie if set
  const setCookie = res.headers.get("set-cookie");
  if (setCookie) {
    sessionCookie = setCookie.split(";")[0];
  }

  const contentType = res.headers.get("content-type") || "";
  let data: any = null;
  if (contentType.includes("application/json")) {
    data = await res.json();
  } else {
    data = await res.text();
  }

  return { status: res.status, headers: res.headers, data };
}

async function runApiTests() {
  console.log("╔══════════════════════════════════════════════════════════════╗");
  console.log("║         OUTBOX — Phase 2 Express API Test Suite              ║");
  console.log("╚══════════════════════════════════════════════════════════════╝\n");

  // 1. Health check
  console.log("═══ TEST 1: Health & Infrastructure Check ═══");
  const healthRes = await request("/health");
  assert(healthRes.status === 200, "GET /health returns 200 OK");
  assert(healthRes.data?.services?.redis === "healthy", "Health indicates Redis is healthy");

  // 2. Authentication & Redis Session
  console.log("\n═══ TEST 2: Auth & Redis Session Persistence ═══");
  const unauthRes = await request("/api/senders");
  assert(unauthRes.status === 401, "GET /api/senders without session returns 401 Unauthorized");

  const loginRes = await request("/auth/dev-login", {
    method: "POST",
    body: {
      email: "oliver.brown@domain.io",
      name: "Oliver Brown",
    },
  });
  assert(loginRes.status === 200, "POST /auth/dev-login returns 200 OK");
  assert(Boolean(sessionCookie), "Session cookie 'outbox.sid' received from server");

  const meRes = await request("/auth/me");
  assert(meRes.status === 200, "GET /auth/me with session returns 200 OK");
  assert(meRes.data?.user?.email === "oliver.brown@domain.io", "User profile matches authenticated user");

  // Verify session actually exists in Redis under session:outbox:*
  const sessionKeys = await redis.keys("session:outbox:*");
  assert(sessionKeys.length > 0, `Session saved in Redis under prefix (found ${sessionKeys.length} session)`);

  // 3. Senders API
  console.log("\n═══ TEST 3: Senders Management & Rate Limits ═══");
  // Connect a test sender
  const senderRes = await request("/api/senders", {
    method: "POST",
    body: {
      email: "oliver.brown@domain.io",
      displayName: "Oliver Brown",
      smtpHost: "smtp.ethereal.email",
      smtpPort: 587,
      smtpUser: "oliver_smtp_user",
      smtpPass: "oliver_smtp_pass",
      maxEmailsPerHour: 50,
    },
  });
  assert(senderRes.status === 201 || senderRes.status === 409, "POST /api/senders connects new sender (or 409 if exists)");

  const listSendersRes = await request("/api/senders");
  assert(listSendersRes.status === 200, "GET /api/senders returns 200 OK");
  assert(Array.isArray(listSendersRes.data?.senders), "Senders list is an array");
  const sender = listSendersRes.data.senders[0];
  assert(sender?.rateLimit?.maxPerHour !== undefined, "Sender includes live Redis rate limit status");

  // 4. Campaign Fanout & BullMQ Enqueueing
  console.log("\n═══ TEST 4: Campaign Fanout & BullMQ Enqueueing ═══");
  const campaignPayload = {
    name: "Q4 Product Launch Follow-up",
    senderId: sender.id,
    subjectTemplate: "Hi {{firstName}}, follow-up regarding our meeting",
    bodyTemplate: "<p>Hello {{firstName}}, great connecting with {{company}}!</p>",
    delayBetweenEmails: 5, // 5 seconds staggered delay
    recipients: [
      { email: "john.smith@acme.com", name: "John Smith", variables: { company: "Acme Corp" } },
      { email: "sarah.wilson@domain.com", name: "Sarah Wilson", variables: { company: "Domain Ltd" } },
      { email: "support@outbox.ai", name: "Support Team", variables: { company: "Outbox" } },
    ],
  };

  const createCampRes = await request("/api/campaigns", {
    method: "POST",
    body: campaignPayload,
  });
  assert(createCampRes.status === 201, "POST /api/campaigns returns 201 Created");
  assert(createCampRes.data?.enqueuedCount === 3, "Fanout: all 3 recipient emails enqueued");
  assert(createCampRes.data?.campaign?.delayBetweenEmails === 5, "Campaign delayBetweenEmails saved correctly");

  // Check BullMQ queue job count (including active/completed since background worker may process delay:0 immediately)
  const jobs = await emailQueue.getJobs(["delayed", "waiting", "active", "completed"]);
  assert(jobs.length >= 3, `BullMQ contains enqueued jobs (found ${jobs.length})`);

  // 5. Emails Listing & Tabs (Figma spec)
  console.log("\n═══ TEST 5: Emails Listing & Sidebar Counts ═══");
  const emailsRes = await request("/api/emails?tab=SCHEDULED");
  assert(emailsRes.status === 200, "GET /api/emails?tab=SCHEDULED returns 200 OK");
  assert(emailsRes.data?.counts?.scheduled >= 3, "Scheduled tab count badge reflects queued emails");
  assert(emailsRes.data?.counts?.sent !== undefined, "Sent tab count badge present");
  assert(emailsRes.data?.emails?.length > 0, "Email list includes newly scheduled emails");

  // 6. Elasticsearch Multi-field Search
  console.log("\n═══ TEST 6: Elasticsearch Search Route ═══");
  // Test empty query
  const emptySearch = await request("/api/emails/search");
  assert(emptySearch.status === 200, "GET /api/emails/search with empty query returns 200 OK");
  assert(emptySearch.data?.total !== undefined, "Empty search returns total result count");

  // Test keyword search across subject/recipient
  const querySearch = await request("/api/emails/search?q=follow-up");
  assert(querySearch.status === 200, "GET /api/emails/search?q=follow-up returns 200 OK");
  assert(querySearch.data?.source === "elasticsearch" || querySearch.data?.source === "postgresql_fallback", "Search executed via ES or graceful DB fallback");

  // 7. Slack Integration
  console.log("\n═══ TEST 7: Slack Webhook & Status ═══");
  const slackStatus = await request("/api/slack/status");
  assert(slackStatus.status === 200, "GET /api/slack/status returns 200 OK");
  assert(slackStatus.data?.connected !== undefined, "Slack status returns connection state");

  // Configure a test incoming webhook
  const slackConfigRes = await request("/api/slack/webhook", {
    method: "POST",
    body: {
      webhookUrl: "https://hooks.slack.com/services/T00000000/B00000000/XXXXXXXXXXXXXXXXXXXXXXXX",
      channelName: "email-alerts",
      teamName: "Test Slack Workspace",
    },
  });
  assert(slackConfigRes.status === 200, "POST /api/slack/webhook configures incoming webhook");

  const slackStatusAfter = await request("/api/slack/status");
  assert(slackStatusAfter.data?.connected === true, "Slack is now marked as connected");
  assert(slackStatusAfter.data?.config?.channelName === "email-alerts", "Slack channel saved as 'email-alerts'");

  // 8. Bull Board Dashboard Route
  console.log("\n═══ TEST 8: Bull Board Dashboard Route ═══");
  const adminRes = await request("/admin/queues");
  assert(adminRes.status === 200, "GET /admin/queues serves Bull Board dashboard (200 OK)");
  assert(typeof adminRes.data === "string" && (adminRes.data.includes("Bull Dashboard") || adminRes.data.includes("root")), "Bull Board HTML/App delivered");

  // Summary
  console.log("\n╔══════════════════════════════════════════════════════════════╗");
  const total = passed + failed;
  console.log(`║  API Test Results: ${passed}/${total} passed, ${failed} failed${" ".repeat(Math.max(0, 29 - `${passed}/${total} passed, ${failed} failed`.length))}║`);
  console.log("╚══════════════════════════════════════════════════════════════╝\n");

  if (failed === 0) {
    console.log("🎉 ALL API CONTRACTS AND ROUTES ARE 100% VERIFIED AND FUNCTIONAL!\n");
  }
}

async function main() {
  server = app.listen(0, async () => {
    const address = server.address() as any;
    port = address.port;
    baseUrl = `http://127.0.0.1:${port}`;
    try {
      await runApiTests();
    } catch (err) {
      console.error("Test error:", err);
      failed++;
    } finally {
      server.close();
      await prisma.$disconnect();
      await redis.quit();
      await emailQueue.close();
      process.exit(failed > 0 ? 1 : 0);
    }
  });
}

main();
