// ─────────────────────────────────────────────────────────────────────────────
// Auth Routes
// ─────────────────────────────────────────────────────────────────────────────

import { Router } from "express";
import passport from "passport";
import { env } from "../config/env";
import { prisma } from "../lib/prisma";
import { logger } from "../lib/logger";

const router = Router();

// Initiate Google OAuth
router.get("/google", (req, res, next) => {
  if (
    !env.GOOGLE_CLIENT_ID ||
    env.GOOGLE_CLIENT_ID === "your-google-client-id"
  ) {
    return res.status(400).json({
      error: "Google OAuth not configured",
      message:
        "Please provide valid GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in backend/.env or use /auth/dev-login for testing.",
    });
  }
  passport.authenticate("google", {
    scope: ["profile", "email"],
    prompt: "select_account",
  })(req, res, next);
});

// Google OAuth callback
router.get(
  "/google/callback",
  passport.authenticate("google", {
    failureRedirect: `${env.FRONTEND_URL}/?error=auth_failed`,
  }),
  (req, res) => {
    // Successful login redirects to frontend dashboard
    res.redirect(`${env.FRONTEND_URL}/dashboard`);
  }
);

// Get current authenticated user
router.get("/me", (req, res) => {
  if (!req.isAuthenticated || !req.isAuthenticated() || !req.user) {
    return res.status(401).json({ user: null });
  }

  const { id, googleId, email, name, avatarUrl, createdAt } = req.user;
  res.json({
    user: {
      id,
      googleId,
      email,
      name,
      avatarUrl,
      createdAt,
    },
  });
});

// Logout
router.post("/logout", (req, res, next) => {
  req.logout((err) => {
    if (err) {
      logger.error({ err }, "Error during logout");
      return next(err);
    }
    req.session.destroy((destroyErr) => {
      if (destroyErr) {
        logger.error({ destroyErr }, "Error destroying session in Redis");
      }
      res.clearCookie("outbox.sid");
      res.json({ success: true, message: "Logged out successfully" });
    });
  });
});

// Dev Login Helper: instant test login without Google OAuth credentials
if (process.env.NODE_ENV !== "production") {
  router.post("/dev-login", async (req, res) => {
    const body = req.body ?? {};
    const email = typeof body.email === "string" && body.email.trim() ? body.email.trim() : "oliver.brown@domain.io";
    const name = typeof body.name === "string" && body.name.trim() ? body.name.trim() : "Oliver Brown";

    const user = await prisma.user.upsert({
      where: { email },
      update: { name },
      create: {
        googleId: `dev-user-${Date.now()}`,
        email,
        name,
        avatarUrl: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&auto=format&fit=crop&q=80",
      },
    });

    req.login(user, (err) => {
      if (err) {
        return res.status(500).json({ error: "Failed to establish dev session" });
      }
      res.json({ success: true, user });
    });
  });
}

export default router;
