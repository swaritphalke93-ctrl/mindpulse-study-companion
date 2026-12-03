import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";

import { db, schema } from "./db";
import { sendAuthEmail } from "./email";

const isProduction = process.env.NODE_ENV === "production";

export const auth = betterAuth({
  appName: "MindPulse",
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: {
    allowedHosts: ["*"],
    fallback: process.env.BETTER_AUTH_URL,
  },
  trustedOrigins: ["*"],
  database: drizzleAdapter(db, { provider: "pg", schema }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    requireEmailVerification: false,
    sendResetPassword: async ({ user, url }) => {
      await sendAuthEmail({
        to: user.email,
        subject: "Reset your MindPulse password",
        body: `Use the link below to choose a new password. It expires in one hour.`,
        actionUrl: url,
      });
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url }) => {
      await sendAuthEmail({
        to: user.email,
        subject: "Verify your MindPulse account",
        body: "Confirm your email address to activate your MindPulse account.",
        actionUrl: url,
      });
    },
  },
  advanced: {
    useSecureCookies: isProduction,
    defaultCookieAttributes: isProduction
      ? undefined
      : { sameSite: "none", secure: true },
  },
  plugins: [nextCookies()],
});

export type Session = typeof auth.$Infer.Session;
export type AuthUser = typeof auth.$Infer.Session.user;
