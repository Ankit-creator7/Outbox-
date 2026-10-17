// ─────────────────────────────────────────────────────────────────────────────
// Senders Routes — Per-Sender Management & Rate Limits
// ─────────────────────────────────────────────────────────────────────────────

import { Router } from "express";
import { z } from "zod";
import nodemailer from "nodemailer";
import { prisma } from "../lib/prisma";
import { requireAuth } from "../auth/middleware";
import { getRateLimitStatus } from "../queue/rate-limiter";
import { logger } from "../lib/logger";

const router = Router();
router.use(requireAuth);

const senderSchema = z.object({
  email: z.string().email(),
  displayName: z.string().min(1),
  smtpHost: z.string().default("smtp.ethereal.email"),
  smtpPort: z.coerce.number().default(587),
  smtpUser: z.string().min(1),
  smtpPass: z.string().min(1),
  maxEmailsPerHour: z.coerce.number().min(1).max(10000).default(50),
});

// List all senders for the logged-in user + their current live hourly rate limit usage
router.get("/", async (req, res) => {
  try {
    const senders = await prisma.sender.findMany({
      where: { userId: req.user!.id },
      orderBy: { createdAt: "desc" },
    });

    // Enrich each sender with live rate limit data from Redis
    const enriched = await Promise.all(
      senders.map(async (sender) => {
        const rateStatus = await getRateLimitStatus(
          sender.id,
          sender.maxEmailsPerHour
        );
        return {
          ...sender,
          rateLimit: rateStatus,
        };
      })
    );

    res.json({ senders: enriched });
  } catch (error) {
    logger.error({ error }, "Error fetching senders");
    res.status(500).json({ error: "Failed to fetch senders" });
  }
});

// Connect a new sender
router.post("/", async (req, res) => {
  try {
    const data = senderSchema.parse(req.body);

    const existing = await prisma.sender.findUnique({
      where: {
        userId_email: {
          userId: req.user!.id,
          email: data.email,
        },
      },
    });

    if (existing) {
      return res.status(409).json({
        error: "Sender already exists",
        message: "You have already connected this email address.",
      });
    }

    const sender = await prisma.sender.create({
      data: {
        userId: req.user!.id,
        ...data,
      },
    });

    logger.info({ senderId: sender.id, email: sender.email }, "Sender connected");
    res.status(201).json({ sender });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: "Validation failed", details: error.errors });
    }
    logger.error({ error }, "Error creating sender");
    res.status(500).json({ error: "Failed to create sender" });
  }
});

// Auto-provision an Ethereal SMTP test account for instant testing
router.post("/provision-ethereal", async (req, res) => {
  try {
    const testAccount = await nodemailer.createTestAccount();
    const displayName = req.body.displayName || req.user!.name || "Test Sender";
    const maxEmailsPerHour = Number(req.body.maxEmailsPerHour) || 10;

    const sender = await prisma.sender.upsert({
      where: {
        userId_email: {
          userId: req.user!.id,
          email: testAccount.user,
        },
      },
      update: {
        displayName,
        smtpHost: testAccount.smtp.host,
        smtpPort: testAccount.smtp.port,
        smtpUser: testAccount.user,
        smtpPass: testAccount.pass,
        maxEmailsPerHour,
      },
      create: {
        userId: req.user!.id,
        email: testAccount.user,
        displayName,
        smtpHost: testAccount.smtp.host,
        smtpPort: testAccount.smtp.port,
        smtpUser: testAccount.user,
        smtpPass: testAccount.pass,
        maxEmailsPerHour,
      },
    });

    logger.info(
      { senderId: sender.id, user: testAccount.user },
      "Auto-provisioned Ethereal sender"
    );

    res.status(201).json({
      sender,
      webUrl: testAccount.web,
      message: "Ethereal test sender provisioned and connected successfully!",
    });
  } catch (error) {
    logger.error({ error }, "Failed to provision Ethereal account");
    res.status(500).json({ error: "Failed to provision test account" });
  }
});

// Update sender settings (e.g. rate limit or display name)
router.patch("/:id", async (req, res) => {
  try {
    const sender = await prisma.sender.findFirst({
      where: { id: req.params.id, userId: req.user!.id },
    });

    if (!sender) {
      return res.status(404).json({ error: "Sender not found" });
    }

    const updateSchema = z.object({
      displayName: z.string().optional(),
      maxEmailsPerHour: z.coerce.number().min(1).max(10000).optional(),
    });

    const data = updateSchema.parse(req.body);
    const updated = await prisma.sender.update({
      where: { id: sender.id },
      data,
    });

    res.json({ sender: updated });
  } catch (error) {
    res.status(500).json({ error: "Failed to update sender" });
  }
});

// Delete sender
router.delete("/:id", async (req, res) => {
  try {
    const sender = await prisma.sender.findFirst({
      where: { id: req.params.id, userId: req.user!.id },
    });

    if (!sender) {
      return res.status(404).json({ error: "Sender not found" });
    }

    await prisma.sender.delete({
      where: { id: sender.id },
    });

    res.json({ success: true, message: "Sender disconnected" });
  } catch (error) {
    res.status(500).json({ error: "Failed to delete sender" });
  }
});

export default router;
