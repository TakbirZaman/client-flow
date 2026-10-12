// src/features/team/schemas.ts
import { z } from "zod";
import { INVITABLE_ROLES } from "@/features/team/rules";

export const inviteSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  role: z.enum(INVITABLE_ROLES),
});
export type InviteInput = z.infer<typeof inviteSchema>;

export const acceptNewUserSchema = z.object({
  name: z.string().trim().min(1).max(100),
  password: z.string().min(10, "Use at least 10 characters").max(200),
});
export type AcceptNewUserInput = z.infer<typeof acceptNewUserSchema>;
