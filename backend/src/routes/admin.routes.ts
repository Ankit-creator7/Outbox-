// ─────────────────────────────────────────────────────────────────────────────
// Bull Board Route & Live Queue Analytics API
// ─────────────────────────────────────────────────────────────────────────────

import path from "path";
import { Router } from "express";
import { createBullBoard } from "@bull-board/api";
import { BullMQAdapter } from "@bull-board/api/bullMQAdapter";
import { ExpressAdapter } from "@bull-board/express";
import { emailQueue } from "../queue/email.queue";
import { redis } from "../config/redis";
import { requireAuth } from "../auth/middleware";
import { env } from "../config/env";

const serverAdapter = new ExpressAdapter();
serverAdapter.setBasePath("/admin/queues");

createBullBoard({
  queues: [
    new BullMQAdapter(emailQueue, {
      displayName: "Outbox Email Dispatch",
      description: "Distributed delayed queue with per-sender rate limiting & SHA-256 idempotency protection",
    }),
  ],
  serverAdapter,
  options: {
    uiConfig: {
      boardTitle: "Outbox Queue Engine",
      miscLinks: [
        { text: "← Back to Dashboard", url: `${env.FRONTEND_URL}/dashboard` },
        { text: "+ Compose Campaign", url: `${env.FRONTEND_URL}/dashboard/compose` },
      ],
      environment: {
        label: "BullMQ 5.0 • Redis 7.0 • PostgreSQL 15",
        color: "#4F46E5",
        textColor: "#FFFFFF",
      },
    },
  },
});

// Override views path to point to our custom elevated EJS template
serverAdapter.setViewsPath(path.join(__dirname, "../views/bull-board"));

export const bullBoardRouter = serverAdapter.getRouter();

// ─── Queue Stats API for In-App Native Monitor ──────────────────────────────
export const queueStatsRouter = Router();

queueStatsRouter.get("/stats", requireAuth, async (req, res) => {
  try {
    const [counts, isPaused, delayedJobs, activeJobs] = await Promise.all([
      emailQueue.getJobCounts("active", "completed", "failed", "delayed", "waiting", "paused"),
      emailQueue.isPaused(),
      emailQueue.getJobs(["delayed"], 0, 15),
      emailQueue.getJobs(["active"], 0, 5),
    ]);

    // Parse Redis memory info
    let redisMemory = "N/A";
    let connectedClients = 1;
    try {
      const infoMem = await redis.info("memory");
      const match = infoMem.match(/used_memory_human:([^\r\n]+)/);
      if (match) redisMemory = match[1];

      const infoClients = await redis.info("clients");
      const clientMatch = infoClients.match(/connected_clients:([^\r\n]+)/);
      if (clientMatch) connectedClients = parseInt(clientMatch[1], 10);
    } catch {
      // ignore
    }

    res.json({
      counts: {
        active: counts.active || 0,
        delayed: counts.delayed || 0,
        waiting: counts.waiting || 0,
        completed: counts.completed || 0,
        failed: counts.failed || 0,
        paused: counts.paused || 0,
        total: Object.values(counts).reduce((a, b) => a + b, 0),
      },
      isPaused,
      redis: {
        memory: redisMemory,
        connectedClients,
        status: "healthy",
      },
      delayedJobs: delayedJobs.map((j) => ({
        id: j.id,
        name: j.name,
        delay: j.opts.delay || 0,
        timestamp: j.timestamp,
        attemptsMade: j.attemptsMade,
        recipientEmail: j.data?.recipientEmail,
        senderId: j.data?.senderId,
      })),
      activeJobs: activeJobs.map((j) => ({
        id: j.id,
        name: j.name,
        recipientEmail: j.data?.recipientEmail,
      })),
    });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to fetch queue statistics", message: err.message });
  }
});
