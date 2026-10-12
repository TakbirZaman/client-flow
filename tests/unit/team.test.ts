// tests/unit/team.test.ts
import { describe, expect, it } from "vitest";
import {
  canChangeRole,
  canInviteRole,
  canManageMember,
  SEAT_LIMITS,
  seatsRemaining,
} from "@/features/team/rules";
import { acceptNewUserSchema, inviteSchema } from "@/features/team/schemas";

describe("who can invite whom", () => {
  it("lets owners invite everyone but owners", () => {
    expect(canInviteRole("OWNER", "ADMIN")).toBe(true);
    expect(canInviteRole("OWNER", "OWNER")).toBe(false);
  });
  it("stops admins from minting other admins (privilege escalation)", () => {
    expect(canInviteRole("ADMIN", "ADMIN")).toBe(false);
    expect(canInviteRole("ADMIN", "MEMBER")).toBe(true);
  });
  it("gives members and finance no invite rights", () => {
    expect(canInviteRole("MEMBER", "MEMBER")).toBe(false);
    expect(canInviteRole("FINANCE", "FINANCE")).toBe(false);
  });
});

describe("managing members", () => {
  it("protects the owner from everyone", () => {
    expect(canManageMember("OWNER", "OWNER")).toBe(false);
    expect(canManageMember("ADMIN", "OWNER")).toBe(false);
  });
  it("stops admins removing other admins", () => {
    expect(canManageMember("ADMIN", "ADMIN")).toBe(false);
    expect(canManageMember("ADMIN", "FINANCE")).toBe(true);
  });
  it("lets only the owner change roles, and never to owner", () => {
    expect(canChangeRole("OWNER", "MEMBER", "ADMIN")).toBe(true);
    expect(canChangeRole("ADMIN", "MEMBER", "FINANCE")).toBe(false);
    expect(canChangeRole("OWNER", "MEMBER", "OWNER")).toBe(false);
    expect(canChangeRole("OWNER", "OWNER", "ADMIN")).toBe(false);
  });
});

describe("seat limits", () => {
  it("matches the pricing table", () => {
    expect(SEAT_LIMITS).toMatchObject({ SOLO: 1, TEAM: 5, AGENCY: 15 });
  });
  it("counts pending invitations against seats and never goes negative", () => {
    expect(seatsRemaining("TEAM", 3, 1)).toBe(1);
    expect(seatsRemaining("TEAM", 5, 2)).toBe(0);
    expect(seatsRemaining("SOLO", 1, 0)).toBe(0);
  });
});

describe("schemas", () => {
  it("normalises email and refuses to invite owners", () => {
    expect(
      inviteSchema.parse({ email: " Jane@Example.COM ", role: "MEMBER" }).email,
    ).toBe("jane@example.com");
    expect(
      inviteSchema.safeParse({ email: "a@b.co", role: "OWNER" }).success,
    ).toBe(false);
  });
  it("requires a strong enough password", () => {
    expect(
      acceptNewUserSchema.safeParse({ name: "Jo", password: "short" }).success,
    ).toBe(false);
  });
});
