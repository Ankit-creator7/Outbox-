// ─────────────────────────────────────────────────────────────────────────────
// Campaigns Routes — Fanout & BullMQ Enqueueing
// ─────────────────────────────────────────────────────────────────────────────

import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { requireAuth } from "../auth/middleware";
import { generateIdempotencyKey } from "../queue/idempotency";
import { enqueueCampaignEmails, type EmailJobData } from "../queue/email.queue";
import { logger } from "../lib/logger";

const router = Router();
router.use(requireAuth);

const recipientSchema = z.object({
  email: z.string().email(),
  name: z.string().optional(),
  variables: z.record(z.string()).optional(),
});

const createCampaignSchema = z.object({
  name: z.string().min(1),
  senderId: z.string().uuid(),
  subjectTemplate: z.string().min(1),
  bodyTemplate: z.string().min(1),
  scheduledAt: z.string().datetime().optional(),
  delayBetweenEmails: z.coerce.number().min(0).max(3600).default(0),
  recipients: z.array(recipientSchema).min(1),
});

/**
 * Helper to interpolate template variables like {{name}} or {{company}}
 */
function interpolate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key) => {
    return vars[key] ?? "";
  });
}

// List user campaigns
router.get("/", async (req, res) => {
  try {
    const campaigns = await prisma.campaign.findMany({
      where: { userId: req.user!.id },
      include: {
        sender: {
          select: {
            id: true,
            email: true,
            displayName: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    res.json({ campaigns });
  } catch (error) {
    logger.error({ error }, "Error fetching campaigns");
    res.status(500).json({ error: "Failed to fetch campaigns" });
  }
});

// Get campaign by ID with associated emails
router.get("/:id", async (req, res) => {
  try {
    const campaign = await prisma.campaign.findFirst({
      where: { id: req.params.id, userId: req.user!.id },
      include: {
        sender: {
          select: {
            id: true,
            email: true,
            displayName: true,
            smtpHost: true,
            smtpPort: true,
            maxEmailsPerHour: true,
          },
        },
        emails: {
          orderBy: { createdAt: "asc" },
        },
      },
    });

    if (!campaign) {
      return res.status(404).json({ error: "Campaign not found" });
    }

    res.json({ campaign });
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch campaign details" });
  }
});

// POST /api/campaigns — Create Campaign & Fanout Emails to BullMQ
router.post("/", async (req, res) => {
  try {
    const data = createCampaignSchema.parse(req.body);

    // Verify sender exists and belongs to the user
    const sender = await prisma.sender.findFirst({
      where: { id: data.senderId, userId: req.user!.id },
    });

    if (!sender) {
      return res.status(404).json({
        error: "Sender not found",
        message: "The specified sender does not exist or does not belong to your account.",
      });
    }

    // Determine baseline schedule time
    const baseScheduledAt = data.scheduledAt
      ? new Date(data.scheduledAt)
      : new Date();

    const campaignStatus =
      baseScheduledAt.getTime() > Date.now() ? "SCHEDULED" : "IN_PROGRESS";

    // 1. Create Campaign in DB
    const campaign = await prisma.campaign.create({
      data: {
        userId: req.user!.id,
        senderId: sender.id,
        name: data.name,
        subjectTemplate: data.subjectTemplate,
        bodyTemplate: data.bodyTemplate,
        status: campaignStatus,
        scheduledAt: baseScheduledAt,
        delayBetweenEmails: data.delayBetweenEmails,
        totalRecipients: data.recipients.length,
      },
    });

    // 2. Prepare Email records & BullMQ Job payloads with staggered offsets
    const emailRowsToInsert: Array<{
      id: string;
      campaignId: string;
      senderId: string;
      recipientEmail: string;
      recipientName: string | null;
      subject: string;
      body: string;
      status: "PENDING" | "QUEUED";
      idempotencyKey: string;
      scheduledAt: Date;
    }> = [];

    const jobDataList: EmailJobData[] = [];

    data.recipients.forEach((recipient, index) => {
      // Calculate staggered schedule offset: baseScheduledAt + index * delayBetweenEmails (seconds)
      const offsetMs = index * data.delayBetweenEmails * 1000;
      const recipientScheduledAt = new Date(baseScheduledAt.getTime() + offsetMs);

      // Generate deterministic idempotency key
      const idempotencyKey = generateIdempotencyKey(
        campaign.id,
        recipient.email,
        recipientScheduledAt.toISOString()
      );

      // Merge variables for template interpolation
      const variables: Record<string, string> = {
        email: recipient.email,
        name: recipient.name || "",
        firstName: (recipient.name || recipient.email.split("@")[0]).split(" ")[0],
        ...(recipient.variables || {}),
      };

      const interpolatedSubject = interpolate(data.subjectTemplate, variables);
      const interpolatedBody = interpolate(data.bodyTemplate, variables);

      // Generate UUID in advance so Email and Job match IDs directly
      const emailId = crypto.randomUUID();

      emailRowsToInsert.push({
        id: emailId,
        campaignId: campaign.id,
        senderId: sender.id,
        recipientEmail: recipient.email,
        recipientName: recipient.name || null,
        subject: interpolatedSubject,
        body: interpolatedBody,
        status: "QUEUED",
        idempotencyKey,
        scheduledAt: recipientScheduledAt,
      });

      jobDataList.push({
        emailId,
        campaignId: campaign.id,
        senderId: sender.id,
        userId: req.user!.id,
        recipientEmail: recipient.email,
        recipientName: recipient.name || null,
        subject: interpolatedSubject,
        body: interpolatedBody,
        idempotencyKey,
        smtpHost: sender.smtpHost,
        smtpPort: sender.smtpPort,
        smtpUser: sender.smtpUser,
        smtpPass: sender.smtpPass,
        senderEmail: sender.email,
        senderDisplayName: sender.displayName,
        maxEmailsPerHour: sender.maxEmailsPerHour,
        scheduledAt: recipientScheduledAt.toISOString(),
      });
    });

    // 3. Batch insert Email rows into PostgreSQL
    await prisma.email.createMany({
      data: emailRowsToInsert.map((e) => ({
        id: e.id,
        campaignId: e.campaignId,
        senderId: e.senderId,
        recipientEmail: e.recipientEmail,
        recipientName: e.recipientName,
        subject: e.subject,
        body: e.body,
        status: e.status,
        idempotencyKey: e.idempotencyKey,
      })),
    });

    // 4. Batch enqueue into BullMQ
    const enqueuedJobIds = await enqueueCampaignEmails(jobDataList);

    logger.info(
      {
        campaignId: campaign.id,
        recipientsCount: data.recipients.length,
        jobsEnqueued: enqueuedJobIds.length,
        delayBetweenEmails: data.delayBetweenEmails,
      },
      "Campaign created and emails enqueued"
    );

    res.status(201).json({
      campaign: {
        ...campaign,
        totalRecipients: data.recipients.length,
      },
      enqueuedCount: enqueuedJobIds.length,
      message: `Campaign scheduled with ${enqueuedJobIds.length} emails.`,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: "Validation failed", details: error.errors });
    }
    logger.error({ error }, "Error creating campaign and fanout");
    res.status(500).json({ error: "Failed to schedule campaign" });
  }
});

export default router;
