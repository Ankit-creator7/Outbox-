// ─────────────────────────────────────────────────────────────────────────────
// Auth Middleware
// ─────────────────────────────────────────────────────────────────────────────

import { type Request, type Response, type NextFunction } from "express";
import { prisma } from "../lib/prisma";

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (req.isAuthenticated && req.isAuthenticated() && req.user) {
    return next();
  }

  // Development bypass helper: If in development mode and X-Dev-User-Email is provided,
  // locate or create that test user to allow automated API testing via cURL/Postman.
  if (process.env.NODE_ENV !== "production") {
    const devEmail = req.header("X-Dev-User-Email");
    if (devEmail) {
      const devUser = await prisma.user.upsert({
        where: { email: devEmail },
        update: {},
        create: {
          googleId: `dev-${devEmail}`,
          email: devEmail,
          name: devEmail.split("@")[0],
          avatarUrl: "https://lh3.googleusercontent.com/a/default-user",
        },
      });
      req.user = devUser;
      return next();
    }
  }

  res.status(401).json({
    error: "Unauthorized",
    message: "You must be authenticated to access this resource",
  });
}
