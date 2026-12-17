import "server-only";
import { betterAuth, type BetterAuthOptions } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { admin } from "better-auth/plugins";
import { env } from "@/env";
import { siteUrl } from "@/lib/site";

const origen =
  env.BETTER_AUTH_URL ??
  (process.env.VERCEL_ENV === "preview" && process.env.VERCEL_URL
    ? `https://${process.env.VERCEL_URL}`
    : siteUrl.origin);

export function configurarAuth(
  database: NonNullable<BetterAuthOptions["database"]>,
) {
  return betterAuth({
    appName: "Voltio & Madera",
    baseURL: origen,
    secret: env.BETTER_AUTH_SECRET,
    database,
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: 12,
    },
    session: { expiresIn: 8 * 60 * 60, updateAge: 60 * 60 },
    advanced: {
      useSecureCookies: new URL(origen).protocol === "https:",
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax" },
    },
    rateLimit: { enabled: true },
    plugins: [admin(), nextCookies()],
  });
}
