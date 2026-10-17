// ─────────────────────────────────────────────────────────────────────────────
// Passport Google OAuth 2.0 Configuration
// ─────────────────────────────────────────────────────────────────────────────

import passport from "passport";
import { Strategy as GoogleStrategy, type Profile } from "passport-google-oauth20";
import { prisma } from "../lib/prisma";
import { env } from "../config/env";
import { logger } from "../lib/logger";

passport.serializeUser((user, done) => {
  done(null, user.id);
});

passport.deserializeUser(async (id: string, done) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id },
    });
    done(null, user ?? null);
  } catch (err) {
    done(err, null);
  }
});

// Configure Google OAuth Strategy if client credentials are provided
if (
  env.GOOGLE_CLIENT_ID &&
  env.GOOGLE_CLIENT_ID !== "your-google-client-id" &&
  env.GOOGLE_CLIENT_SECRET &&
  env.GOOGLE_CLIENT_SECRET !== "your-google-client-secret"
) {
  passport.use(
    new GoogleStrategy(
      {
        clientID: env.GOOGLE_CLIENT_ID,
        clientSecret: env.GOOGLE_CLIENT_SECRET,
        callbackURL: env.GOOGLE_CALLBACK_URL,
      },
      async (accessToken, refreshToken, profile: Profile, done) => {
        try {
          const email = profile.emails?.[0]?.value;
          if (!email) {
            return done(new Error("No email found in Google profile"), undefined);
          }

          const name = profile.displayName || email.split("@")[0];
          const avatarUrl = profile.photos?.[0]?.value ?? null;

          // Upsert user based on stable googleId
          const user = await prisma.user.upsert({
            where: { googleId: profile.id },
            update: {
              name,
              avatarUrl,
              email,
            },
            create: {
              googleId: profile.id,
              email,
              name,
              avatarUrl,
            },
          });

          logger.info({ userId: user.id, email: user.email }, "Google OAuth login successful");
          return done(null, user);
        } catch (error) {
          logger.error({ error }, "Error during Google OAuth strategy execution");
          return done(error, undefined);
        }
      }
    )
  );
} else {
  logger.warn(
    "Google OAuth credentials not configured in .env. Real OAuth will be disabled until valid credentials are provided."
  );
}

export default passport;
