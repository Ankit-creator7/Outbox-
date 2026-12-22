// ─────────────────────────────────────────────────────────────────────────────
// Emails Routes — List, Detail, and Elasticsearch Search
// ─────────────────────────────────────────────────────────────────────────────

import { Router } from "express";
import { prisma } from "../lib/prisma";
import { requireAuth } from "../auth/middleware";
import { esClient } from "../config/elasticsearch";
import { logger } from "../lib/logger";

const router = Router();
router.use(requireAuth);

// GET /api/emails/search — Elasticsearch Search Route
router.get("/search", async (req, res) => {
  try {
    const q = (req.query.q as string)?.trim() || "";
    const status = req.query.status as string | undefined;
    const limit = Math.min(Number(req.query.limit) || 20, 100);
    const offset = Number(req.query.offset) || 0;

    const userId = req.user!.id;

    // Try Elasticsearch search first
    try {
      const mustClauses: any[] = [{ term: { user_id: userId } }];

      if (status) {
        mustClauses.push({ term: { status: status.toUpperCase() } });
      }

      if (q) {
        mustClauses.push({
          multi_match: {
            query: q,
            fields: ["subject^2", "body", "recipient_email", "recipient_name"],
            fuzziness: "AUTO",
          },
        });
      } else {
        mustClauses.push({ match_all: {} });
      }

      const esResult = await esClient.search({
        index: "emails",
        from: offset,
        size: limit,
        query: {
          bool: {
            must: mustClauses,
          },
        },
        sort: [{ sent_at: { order: "desc", unmapped_type: "date" } }],
      });

      const hits = esResult.hits.hits.map((hit) => {
        const src = (hit._source as Record<string, any>) || {};
        return {
          id: hit._id,
          ...src,
          recipientEmail: src.recipientEmail || src.recipient_email || "",
          recipientName: src.recipientName || src.recipient_name || null,
          subject: src.subject || "",
          body: src.body || "",
          status: src.status || "QUEUED",
          createdAt: src.createdAt || src.created_at || new Date().toISOString(),
          sentAt: src.sentAt || src.sent_at || null,
          sender: src.sender || {
            email: src.senderEmail || src.sender_email || "",
            displayName: src.senderDisplayName || src.sender_display_name || src.sender_email || "Sender",
          },
        };
      });

      const total =
        typeof esResult.hits.total === "number"
          ? esResult.hits.total
          : esResult.hits.total?.value ?? hits.length;

      return res.json({
        source: "elasticsearch",
        total,
        emails: hits,
      });
    } catch (esError) {
      // Graceful fallback to PostgreSQL if Elasticsearch encounters an error
      logger.warn(
        { esError, query: q },
        "Elasticsearch search failed, falling back to PostgreSQL"
      );

      const whereClause: any = {
        campaign: { userId },
      };

      if (status) {
        whereClause.status = status.toUpperCase();
      }

      if (q) {
        whereClause.OR = [
          { subject: { contains: q, mode: "insensitive" } },
          { body: { contains: q, mode: "insensitive" } },
          { recipientEmail: { contains: q, mode: "insensitive" } },
          { recipientName: { contains: q, mode: "insensitive" } },
        ];
      }

      const [emails, total] = await Promise.all([
        prisma.email.findMany({
          where: whereClause,
          include: {
            sender: { select: { email: true, displayName: true } },
          },
          orderBy: { createdAt: "desc" },
          skip: offset,
          take: limit,
        }),
        prisma.email.count({ where: whereClause }),
      ]);

      return res.json({
        source: "postgresql_fallback",
        total,
        emails,
      });
    }
  } catch (error) {
    logger.error({ error }, "Error searching emails");
    res.status(500).json({ error: "Failed to execute search query" });
  }
});

// GET /api/emails — List emails with tab filters (SCHEDULED vs SENT) and sidebar counts
router.get("/", async (req, res) => {
  try {
    const userId = req.user!.id;
    const tab = (req.query.tab as string)?.toUpperCase() || "SCHEDULED";
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Number(req.query.limit) || 20);
    const skip = (page - 1) * limit;

    // Filter statuses based on selected tab from Figma
    // Scheduled tab includes QUEUED, PENDING, and RATE_LIMITED
    // Sent tab includes SENT
    const statusFilter =
      tab === "SENT"
        ? { in: ["SENT" as const] }
        : { in: ["QUEUED" as const, "PENDING" as const, "RATE_LIMITED" as const, "SENDING" as const] };

    const [emails, total, scheduledCount, sentCount] = await Promise.all([
      prisma.email.findMany({
        where: {
          campaign: { userId },
          status: statusFilter,
        },
        include: {
          sender: { select: { id: true, email: true, displayName: true } },
          campaign: { select: { id: true, name: true, scheduledAt: true } },
          attachments: { select: { id: true, filename: true, sizeBytes: true, mimeType: true } },
        },
        orderBy: tab === "SENT" ? { sentAt: "desc" } : { createdAt: "desc" },
        skip,
        take: limit,
      }),
      prisma.email.count({
        where: {
          campaign: { userId },
          status: statusFilter,
        },
      }),
      // Counts for sidebar badges
      prisma.email.count({
        where: {
          campaign: { userId },
          status: { in: ["QUEUED", "PENDING", "RATE_LIMITED", "SENDING"] },
        },
      }),
      prisma.email.count({
        where: {
          campaign: { userId },
          status: "SENT",
        },
      }),
    ]);

    res.json({
      emails,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
      counts: {
        scheduled: scheduledCount,
        sent: sentCount,
      },
    });
  } catch (error) {
    logger.error({ error }, "Error fetching email list");
    res.status(500).json({ error: "Failed to fetch emails" });
  }
});

// GET /api/emails/:id — Email detail view
router.get("/:id", async (req, res) => {
  try {
    const email = await prisma.email.findFirst({
      where: {
        id: req.params.id,
        campaign: { userId: req.user!.id },
      },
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
        campaign: true,
        attachments: true,
      },
    });

    if (!email) {
      return res.status(404).json({ error: "Email not found" });
    }

    res.json({ email });
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch email details" });
  }
});

export default router;
