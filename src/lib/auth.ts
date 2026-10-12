// src/lib/auth.ts
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { authConfig } from "@/lib/auth.config";
import { z } from "zod";
import { authenticate } from "@/features/auth/service";
import { completeTwoFactorLogin } from "@/features/auth/two-factor";

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      credentials: { email: {}, password: {} },
      authorize: async (raw) => authenticate(raw),
    }),
    // Second step for accounts with 2FA: a signed pending token (password already verified) + a code.
    Credentials({
      id: "totp",
      name: "totp",
      credentials: { pending: {}, code: {} },
      authorize: async (raw) => {
        const parsed = z
          .object({
            pending: z.string().min(1).max(300),
            code: z.string().min(1).max(40),
          })
          .safeParse(raw);
        return parsed.success
          ? completeTwoFactorLogin(parsed.data.pending, parsed.data.code)
          : null;
      },
    }),
  ],
});
