// ─────────────────────────────────────────────────────────────────────────────
// Slack Routes — Authorization & Webhook Management
// ─────────────────────────────────────────────────────────────────────────────

import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { env } from "../config/env";
import { requireAuth } from "../auth/middleware";
import { logger } from "../lib/logger";

const router = Router();
router.use(requireAuth);

function isSafeWebhookUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "::1" ||
      host === "[::1]" ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

// GET /api/slack/status — Check if user has Slack configured
router.get("/status", async (req, res) => {
  try {
    const slackConfig = await prisma.slackConfig.findUnique({
      where: { userId: req.user!.id },
      select: {
        id: true,
        teamName: true,
        channelName: true,
        webhookUrl: true,
        enabled: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    res.json({
      connected: Boolean(slackConfig && slackConfig.enabled),
      config: slackConfig,
      oauthAvailable: Boolean(
        env.SLACK_CLIENT_ID &&
          env.SLACK_CLIENT_ID !== "your-slack-client-id" &&
          env.SLACK_CLIENT_SECRET
      ),
    });
  } catch (error) {
    logger.error({ error }, "Error fetching Slack status");
    res.status(500).json({ error: "Failed to retrieve Slack status" });
  }
});

// GET /api/slack/authorize — Redirects or returns Slack OAuth URL
router.get("/authorize", (req, res) => {
  if (
    !env.SLACK_CLIENT_ID ||
    env.SLACK_CLIENT_ID === "your-slack-client-id" ||
    !env.SLACK_REDIRECT_URI
  ) {
    return res.status(400).json({
      error: "Slack OAuth not configured",
      message:
        "Please provide SLACK_CLIENT_ID, SLACK_CLIENT_SECRET, and SLACK_REDIRECT_URI in backend/.env, or use POST /api/slack/webhook to configure directly with an incoming webhook URL.",
    });
  }

  // Request incoming webhook scope so Slack prompts the user to pick a channel
  const scopes = ["incoming-webhook", "chat:write"];
  const slackAuthUrl = `https://slack.com/oauth/v2/authorize?client_id=${
    env.SLACK_CLIENT_ID
  }&scope=${scopes.join(",")}&redirect_uri=${encodeURIComponent(
    env.SLACK_REDIRECT_URI
  )}`;

  res.json({ url: slackAuthUrl });
});

// GET /api/slack/callback — Slack OAuth Callback
router.get("/callback", async (req, res) => {
  const code = req.query.code as string;

  if (!code) {
    return res.redirect(
      `${env.FRONTEND_URL}/dashboard?slack_error=no_code_provided`
    );
  }

  try {
    const tokenResponse = await fetch("https://slack.com/api/oauth.v2.access", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: env.SLACK_CLIENT_ID!,
        client_secret: env.SLACK_CLIENT_SECRET!,
        redirect_uri: env.SLACK_REDIRECT_URI!,
      }),
    });

    const data = (await tokenResponse.json()) as any;

    if (!data.ok) {
      logger.error({ slackError: data.error }, "Slack OAuth exchange failed");
      return res.redirect(
        `${env.FRONTEND_URL}/dashboard?slack_error=${encodeURIComponent(
          data.error || "oauth_failed"
        )}`
      );
    }

    // Extract incoming webhook information
    const incomingWebhook = data.incoming_webhook;
    const webhookUrl = incomingWebhook?.url;
    const channelId = incomingWebhook?.channel_id || "general";
    const channelName = incomingWebhook?.channel || "general";
    const teamId = data.team?.id || "unknown";
    const teamName = data.team?.name || "Slack Workspace";
    const accessToken = data.access_token || "";

    if (!webhookUrl) {
      return res.redirect(
        `${env.FRONTEND_URL}/dashboard?slack_error=no_webhook_url`
      );
    }

    // Upsert user SlackConfig (handles both initial setup and reconnect paths safely)
    await prisma.slackConfig.upsert({
      where: { userId: req.user!.id },
      update: {
        teamId,
        teamName,
        channelId,
        channelName,
        webhookUrl,
        accessToken,
        enabled: true,
      },
      create: {
        userId: req.user!.id,
        teamId,
        teamName,
        channelId,
        channelName,
        webhookUrl,
        accessToken,
        enabled: true,
      },
    });

    logger.info(
      { userId: req.user!.id, teamName, channelName },
      "Slack workspace connected successfully"
    );

    res.redirect(`${env.FRONTEND_URL}/dashboard?slack=connected`);
  } catch (error) {
    logger.error({ error }, "Exception during Slack OAuth callback");
    res.redirect(`${env.FRONTEND_URL}/dashboard?slack_error=server_error`);
  }
});

// POST /api/slack/webhook — Direct Incoming Webhook configuration
router.post("/webhook", async (req, res) => {
  const schema = z.object({
    webhookUrl: z.string().url().refine(isSafeWebhookUrl, {
      message: "Webhook URL must use HTTPS and point to a public host",
    }),
    channelName: z.string().default("alerts"),
    teamName: z.string().default("Custom Slack"),
  });

  try {
    const data = schema.parse(req.body);

    const config = await prisma.slackConfig.upsert({
      where: { userId: req.user!.id },
      update: {
        webhookUrl: data.webhookUrl,
        channelName: data.channelName,
        teamName: data.teamName,
        enabled: true,
      },
      create: {
        userId: req.user!.id,
        teamId: "manual",
        teamName: data.teamName,
        channelId: "manual",
        channelName: data.channelName,
        webhookUrl: data.webhookUrl,
        accessToken: "manual",
        enabled: true,
      },
    });

    res.json({
      success: true,
      message: "Slack webhook configured successfully",
      config: {
        teamName: config.teamName,
        channelName: config.channelName,
        enabled: config.enabled,
      },
    });
  } catch (error) {
    res.status(400).json({ error: "Invalid webhook payload", details: error });
  }
});

// POST /api/slack/test — Send a live test notification
router.post("/test", async (req, res) => {
  try {
    const config = await prisma.slackConfig.findUnique({
      where: { userId: req.user!.id },
    });

    if (!config || !config.webhookUrl) {
      return res.status(400).json({
        error: "Slack not connected",
        message: "Please configure Slack integration first.",
      });
    }

    const testPayload = {
      text: `🚀 *Outbox Email Scheduler Test* — Slack alerts are successfully connected to \`${config.channelName}\`! You will receive notifications here whenever a sender reaches their rate limit.`,
    };

    if (!isSafeWebhookUrl(config.webhookUrl)) {
      return res.status(400).json({
        error: "Invalid webhook URL",
        message: "Webhook URL must use HTTPS and point to a public host.",
      });
    }

    let slackRes;
    try {
      slackRes = await fetch(config.webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(testPayload),
      });
    } catch (netErr: any) {
      return res.status(502).json({
        error: "Network error reaching Slack",
        details: netErr.message || "Failed to reach the webhook server.",
      });
    }

    if (!slackRes.ok) {
      const responseText = await slackRes.text();
      const isPlaceholder = config.webhookUrl.includes("XXXX") || config.webhookUrl.includes("T00000000");
      return res.status(502).json({
        error: "Slack webhook dispatch failed",
        details: isPlaceholder
          ? "This is currently a dummy placeholder webhook URL from initial testing. Please click 'Edit Webhook' below and enter your real Slack Incoming Webhook URL (or use Sandbox Test Webhook)."
          : `Slack API returned status ${slackRes.status} (${responseText || slackRes.statusText})`,
      });
    }

    res.json({ success: true, message: "Test alert dispatched to Slack!" });
  } catch (error) {
    logger.error({ error }, "Error sending Slack test message");
    res.status(500).json({ error: "Failed to dispatch Slack test alert" });
  }
});

// DELETE /api/slack — Disconnect Slack
router.delete("/", async (req, res) => {
  try {
    await prisma.slackConfig.deleteMany({
      where: { userId: req.user!.id },
    });
    res.json({ success: true, message: "Slack integration disconnected" });
  } catch (error) {
    res.status(500).json({ error: "Failed to disconnect Slack" });
  }
});

export default router;
