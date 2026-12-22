// ─────────────────────────────────────────────────────────────────────────────
// Express Application Setup
// ─────────────────────────────────────────────────────────────────────────────

import express, { type Request, type Response, type NextFunction } from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import session from "express-session";
import { RedisStore } from "connect-redis";
import { env } from "./config/env";
import { redis } from "./config/redis";
import passport from "./auth/passport";
import { logger } from "./lib/logger";

// Import route modules
import authRoutes from "./routes/auth.routes";
import sendersRoutes from "./routes/senders.routes";
import campaignsRoutes from "./routes/campaigns.routes";
import emailsRoutes from "./routes/emails.routes";
import slackRoutes from "./routes/slack.routes";
import { bullBoardRouter, queueStatsRouter } from "./routes/admin.routes";
import { requireAuth } from "./auth/middleware";

export const app = express();

// Security and utility middleware
app.use(
  helmet({
    contentSecurityPolicy: false, // Allows Bull Board dashboard assets to load cleanly
    frameguard: false, // Allows embedding Bull Board inside frontend iframe
  })
);

app.use(
  cors({
    origin: [env.FRONTEND_URL, "http://localhost:3000", "http://127.0.0.1:3000"],
    credentials: true,
  })
);

app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(morgan(env.NODE_ENV === "production" ? "combined" : "dev"));

// ─── Redis Session Configuration ────────────────────────────────────────────
// Stores session in Redis via connect-redis so sessions survive server restarts.
const redisStore = new RedisStore({
  client: redis,
  prefix: "session:outbox:",
});

app.use(
  session({
    store: redisStore,
    name: "outbox.sid",
    secret: env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: env.NODE_ENV === "production",
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    },
  })
);

// Initialize Passport for Google OAuth
app.use(passport.initialize());
app.use(passport.session());

// ─── Health Route ───────────────────────────────────────────────────────────
app.get("/health", async (req, res) => {
  let redisHealthy = false;
  try {
    const pong = await redis.ping();
    redisHealthy = pong === "PONG";
  } catch {
    redisHealthy = false;
  }

  res.json({
    status: redisHealthy ? "ok" : "degraded",
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    services: {
      redis: redisHealthy ? "healthy" : "disconnected",
      environment: env.NODE_ENV,
    },
  });
});

// ─── API Routes ─────────────────────────────────────────────────────────────
app.use("/auth", authRoutes);
app.use("/api/senders", sendersRoutes);
app.use("/api/campaigns", campaignsRoutes);
app.use("/api/emails", emailsRoutes);
app.use("/api/slack", slackRoutes);
app.use("/api/queue", queueStatsRouter);
app.use("/admin/queues", requireAuth, bullBoardRouter);

// ─── 404 Handler ────────────────────────────────────────────────────────────
app.use((req: Request, res: Response) => {
  res.status(404).json({
    error: "Not Found",
    message: `Cannot ${req.method} ${req.originalUrl}`,
  });
});

// ─── Global Error Handler ───────────────────────────────────────────────────
app.use((err: any, req: Request, res: Response, next: NextFunction) => {
  logger.error(
    {
      err: err.message,
      stack: err.stack,
      url: req.originalUrl,
      method: req.method,
    },
    "Unhandled Application Error"
  );

  const statusCode = err.status || err.statusCode || 500;
  const isServerErrorInProd = statusCode >= 500 && env.NODE_ENV === "production";
  res.status(statusCode).json({
    error: err.name || "Internal Server Error",
    message: isServerErrorInProd
      ? "An unexpected error occurred"
      : err.message || "An unexpected error occurred",
    ...(env.NODE_ENV === "development" ? { stack: err.stack } : {}),
  });
});
