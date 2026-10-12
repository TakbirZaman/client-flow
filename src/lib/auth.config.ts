// src/lib/auth.config.ts  (edge-safe: no DB, no argon2)
import type { NextAuthConfig } from "next-auth";

const PUBLIC_PREFIXES = [
  "/login",
  "/signup",
  "/portal",
  "/sign",
  "/invite",
  "/api/auth",
  "/api/v1",
  "/api/webhooks",
  "/api/mobile",
  "/api/health/",
];

export const authConfig = {
  pages: { signIn: "/login" },
  session: { strategy: "jwt", maxAge: 60 * 60 * 24 * 7 },
  providers: [],
  callbacks: {
    authorized({ auth, request }) {
      const { pathname } = request.nextUrl;
      if (
        pathname === "/" ||
        PUBLIC_PREFIXES.some((p) => pathname.startsWith(p))
      )
        return true;
      return Boolean(auth?.user);
    },
    jwt({ token, user }) {
      if (user?.id) token.sub = user.id;
      return token;
    },
    session({ session, token }) {
      if (token.sub) session.user.id = token.sub;
      return session;
    },
  },
} satisfies NextAuthConfig;
