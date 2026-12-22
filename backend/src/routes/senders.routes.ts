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

function sanitizeSender<T extends { smtpPass?: string }>(sender: T): Omit<T, "smtpPass"> {
  const { smtpPass, ...safe } = sender;
  void smtpPass;
  return safe;
}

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
          ...sanitizeSender(sender),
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
    res.status(201).json({ sender: sanitizeSender(sender) });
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
    // Explicitly enforce cache disable so every call generates a brand-new test mailbox
    process.env.ETHEREAL_CACHE = "false";

    const userId = req.user!.id;
    const existingCount = await prisma.sender.count({ where: { userId } });

    let testAccount: nodemailer.TestAccount | null = null;
    let lastError: any = null;

    // Retry up to 3 times to get a fresh, non-colliding test account from Ethereal
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const candidate = await nodemailer.createTestAccount();
        // Guard against any collision with existing accounts for this user
        const existingSender = await prisma.sender.findUnique({
          where: {
            userId_email: {
              userId,
              email: candidate.user,
            },
          },
        });

        if (!existingSender) {
          testAccount = candidate;
          break;
        }

        logger.warn(
          { attempt, email: candidate.user, userId },
          "Ethereal returned an account that is already connected for this user. Retrying..."
        );
      } catch (err: any) {
        lastError = err;
        logger.warn(
          { attempt, err: err?.message || err },
          "Attempt to create Ethereal test account failed, retrying..."
        );
        if (attempt < 3) {
          await new Promise((resolve) => setTimeout(resolve, 600));
        }
      }
    }

    if (!testAccount) {
      throw lastError || new Error("Failed to obtain a fresh test account from Ethereal");
    }

    const defaultName = `Test Mailbox #${existingCount + 1}`;
    const displayName =
      req.body.displayName &&
      req.body.displayName !== "Test Mailbox" &&
      req.body.displayName !== "Test Sender"
        ? req.body.displayName
        : defaultName;
    const maxEmailsPerHour = Number(req.body.maxEmailsPerHour) || 20;

    const sender = await prisma.sender.create({
      data: {
        userId,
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
      { senderId: sender.id, user: testAccount.user, displayName },
      "Auto-provisioned Ethereal sender"
    );

    res.status(201).json({
      sender: sanitizeSender(sender),
      webUrl: testAccount.web,
      message: `Ethereal sender "${displayName}" provisioned successfully!`,
    });
  } catch (error: any) {
    logger.error(
      { error: error?.message || error, stack: error?.stack },
      "Failed to provision Ethereal account"
    );
    res.status(500).json({
      error: "Failed to provision test account",
      message:
        error?.message ||
        "The test mail service was temporarily unavailable. Please try again in a moment.",
    });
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

    res.json({ sender: sanitizeSender(updated) });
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
