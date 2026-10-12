// src/features/team/rules.ts
// Pure authorisation rules for team management. Unit tested.
import type { Plan, Role } from "@prisma/client";

/** Seats per plan, from the pricing table. */
export const SEAT_LIMITS: Record<Plan, number> = {
  SOLO: 1,
  TEAM: 5,
  AGENCY: 15,
  ENTERPRISE: 10_000,
};

export const INVITABLE_ROLES = ["ADMIN", "MEMBER", "FINANCE"] as const;
export type InvitableRole = (typeof INVITABLE_ROLES)[number];

/** Owners can invite anyone except another owner; admins can only invite non-privileged roles. */
export function canInviteRole(actor: Role, target: Role): boolean {
  if (actor === "OWNER") return target !== "OWNER";
  if (actor === "ADMIN") return target === "MEMBER" || target === "FINANCE";
  return false;
}

/** The owner can never be removed or demoted; admins can only manage non-privileged members. */
export function canManageMember(actor: Role, target: Role): boolean {
  if (target === "OWNER") return false;
  if (actor === "OWNER") return true;
  if (actor === "ADMIN") return target === "MEMBER" || target === "FINANCE";
  return false;
}

/** Only the owner changes roles, and nobody can be promoted to owner. */
export function canChangeRole(actor: Role, current: Role, next: Role): boolean {
  return actor === "OWNER" && current !== "OWNER" && next !== "OWNER";
}

export function seatsRemaining(
  plan: Plan,
  members: number,
  pendingInvites: number,
): number {
  return Math.max(0, SEAT_LIMITS[plan] - members - pendingInvites);
}
