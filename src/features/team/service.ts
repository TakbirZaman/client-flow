import { lockWorkspace } from "@/lib/manage";
import { putEmail } from "@/lib/outbox";
// src/features/team/service.ts
import argon2 from "argon2";
import type { Plan, Role } from "@prisma/client";
import { prisma, withTenant, type Tx } from "@/lib/db";
import { audit } from "@/lib/audit";
import { getConfig } from "@/lib/config";
import { randomToken, sha256 } from "@/lib/crypto";
import { conflict, forbidden, notFound } from "@/lib/errors";
import { escapeHtml } from "@/features/automations/template";
import {
  canChangeRole,
  canInviteRole,
  canManageMember,
  seatsRemaining,
  SEAT_LIMITS,
} from "@/features/team/rules";
import type { AcceptNewUserInput, InviteInput } from "@/features/team/schemas";
import type { WorkspaceContext } from "@/types";

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function assertManager(ctx: WorkspaceContext): void {
  if (ctx.role !== "OWNER" && ctx.role !== "ADMIN") throw forbidden();
}

const auditAs = (
  ctx: WorkspaceContext,
  action: string,
  entity: string,
  entityId: string,
): Promise<void> =>
  withTenant(ctx, (tx) => audit(tx, ctx, action, entity, entityId));

// ---------------- listing ----------------

export interface TeamView {
  plan: Plan;
  seatLimit: number;
  seatsLeft: number;
  members: {
    membershipId: string;
    userId: string;
    name: string | null;
    email: string;
    role: Role;
  }[];
  invitations: { id: string; email: string; role: Role; expiresAt: Date }[];
}

export async function listTeam(ctx: WorkspaceContext): Promise<TeamView> {
  assertManager(ctx);
  const now = new Date();
  const [workspace, members, invitations] = await Promise.all([
    prisma.workspace.findUniqueOrThrow({
      where: { id: ctx.workspaceId },
      select: { plan: true },
    }),
    prisma.membership.findMany({
      where: { workspaceId: ctx.workspaceId },
      orderBy: { createdAt: "asc" },
      include: { user: { select: { name: true, email: true } } },
    }),
    prisma.invitation.findMany({
      where: {
        workspaceId: ctx.workspaceId,
        acceptedAt: null,
        expiresAt: { gt: now },
      },
      orderBy: { createdAt: "desc" },
    }),
  ]);
  return {
    plan: workspace.plan,
    seatLimit: SEAT_LIMITS[workspace.plan],
    seatsLeft: seatsRemaining(
      workspace.plan,
      members.length,
      invitations.length,
    ),
    members: members.map((m) => ({
      membershipId: m.id,
      userId: m.userId,
      name: m.user.name,
      email: m.user.email,
      role: m.role,
    })),
    invitations: invitations.map((i) => ({
      id: i.id,
      email: i.email,
      role: i.role,
      expiresAt: i.expiresAt,
    })),
  };
}

export async function listMyWorkspaces(
  userId: string,
): Promise<{ id: string; name: string }[]> {
  const rows = await prisma.membership.findMany({
    where: { userId },
    orderBy: { createdAt: "asc" },
    select: { workspace: { select: { id: true, name: true } } },
  });
  return rows.map((r) => r.workspace);
}

// ---------------- invite / revoke / remove / change role ----------------

export async function inviteMember(
  ctx: WorkspaceContext,
  input: InviteInput,
): Promise<void> {
  assertManager(ctx);
  if (!canInviteRole(ctx.role, input.role))
    throw forbidden("Only the owner can invite admins");

  const token = randomToken(32);
  await withTenant(ctx, async (tx) => {
    await lockWorkspace(tx, ctx.workspaceId);
    const actor = await tx.membership.findUnique({
      where: {
        userId_workspaceId: {
          userId: ctx.userId,
          workspaceId: ctx.workspaceId,
        },
      },
    });
    if (!actor || !canInviteRole(actor.role, input.role)) throw forbidden();
    const workspace = await tx.workspace.findUniqueOrThrow({
      where: { id: ctx.workspaceId },
    });
    const existing = await tx.membership.findFirst({
      where: { workspaceId: ctx.workspaceId, user: { email: input.email } },
    });
    if (existing) throw conflict("This person is already on your team");
    const now = new Date();
    const members = await tx.membership.count({
      where: { workspaceId: ctx.workspaceId },
    });
    const pending = await tx.invitation.count({
      where: {
        workspaceId: ctx.workspaceId,
        email: { not: input.email },
        acceptedAt: null,
        expiresAt: { gt: now },
      },
    });
    if (seatsRemaining(workspace.plan, members, pending) < 1)
      throw conflict("Your plan has no remaining seats");
    await tx.invitation.deleteMany({
      where: {
        workspaceId: ctx.workspaceId,
        email: input.email,
        acceptedAt: null,
      },
    });
    await tx.invitation.create({
      data: {
        workspaceId: ctx.workspaceId,
        email: input.email,
        role: input.role,
        tokenHash: sha256(token),
        expiresAt: new Date(now.getTime() + INVITE_TTL_MS),
      },
    });
    await audit(tx, ctx, "team.invite", "Invitation", input.email);
    const link = `${getConfig().APP_URL}/invite/${token}`;
    await putEmail(
      ctx.workspaceId,
      {
        to: input.email,
        subject: `Join ${workspace.name} on ClientFlow`.replace(/[\r\n]/g, " "),
        html: `<p>You are invited to join <strong>${escapeHtml(workspace.name)}</strong>.</p><p><a href="${link}">Accept invitation</a></p>`,
      },
      tx,
    );
  });
}

export async function revokeInvitation(
  ctx: WorkspaceContext,
  id: string,
): Promise<void> {
  assertManager(ctx);
  const { count } = await prisma.invitation.deleteMany({
    where: { id, workspaceId: ctx.workspaceId, acceptedAt: null },
  });
  if (count === 0) throw notFound("Invitation");
  await auditAs(ctx, "team.invite_revoked", "Invitation", id);
}

export async function removeMember(
  ctx: WorkspaceContext,
  membershipId: string,
): Promise<void> {
  assertManager(ctx);
  await withTenant(ctx, async (tx) => {
    await lockWorkspace(tx, ctx.workspaceId);
    const actor = await tx.membership.findUnique({
      where: {
        userId_workspaceId: {
          userId: ctx.userId,
          workspaceId: ctx.workspaceId,
        },
      },
    });
    const target = await tx.membership.findFirst({
      where: { id: membershipId, workspaceId: ctx.workspaceId },
    });
    if (!target) throw notFound("Member");
    if (
      !actor ||
      target.userId === ctx.userId ||
      !canManageMember(actor.role, target.role)
    )
      throw forbidden();
    await tx.membership.delete({ where: { id: target.id } });
    await audit(tx, ctx, "team.member_removed", "Membership", target.id);
  });
}

export async function changeMemberRole(
  ctx: WorkspaceContext,
  membershipId: string,
  role: Role,
): Promise<void> {
  assertManager(ctx);
  await withTenant(ctx, async (tx) => {
    await lockWorkspace(tx, ctx.workspaceId);
    const actor = await tx.membership.findUnique({
      where: {
        userId_workspaceId: {
          userId: ctx.userId,
          workspaceId: ctx.workspaceId,
        },
      },
    });
    const target = await tx.membership.findFirst({
      where: { id: membershipId, workspaceId: ctx.workspaceId },
    });
    if (!target) throw notFound("Member");
    if (!actor || !canChangeRole(actor.role, target.role, role))
      throw forbidden();
    await tx.membership.update({ where: { id: target.id }, data: { role } });
    await audit(tx, ctx, "team.role_changed", "Membership", target.id);
  });
}

// ---------------- accepting (public, authorised by the unguessable token) ----------------

export interface InvitationView {
  id: string;
  workspaceId: string;
  workspaceName: string;
  email: string;
  role: Role;
}

export async function resolveInvitation(
  token: string,
): Promise<InvitationView | null> {
  if (token.length < 20 || token.length > 100) return null;
  const inv = await prisma.invitation.findUnique({
    where: { tokenHash: sha256(token) },
    include: { workspace: { select: { name: true } } },
  });
  if (!inv || inv.acceptedAt || inv.expiresAt < new Date()) return null;
  return {
    id: inv.id,
    workspaceId: inv.workspaceId,
    workspaceName: inv.workspace.name,
    email: inv.email,
    role: inv.role,
  };
}

/** One conditional UPDATE: an invitation can be redeemed exactly once, even under a race. */
async function claim(tx: Tx, id: string): Promise<void> {
  const { count } = await tx.invitation.updateMany({
    where: { id, acceptedAt: null, expiresAt: { gt: new Date() } },
    data: { acceptedAt: new Date() },
  });
  if (count === 0) throw conflict("This invitation is no longer valid");
}

/** Creates the account for the invited address. The invite email itself proves ownership of it. */
export async function acceptAsNewUser(
  token: string,
  input: AcceptNewUserInput,
): Promise<{ email: string }> {
  const inv = await resolveInvitation(token);
  if (!inv) throw notFound("Invitation");
  const existing = await prisma.user.findUnique({
    where: { email: inv.email },
    select: { id: true },
  });
  if (existing)
    throw conflict(
      "An account with this email already exists. Please sign in to accept.",
    );

  const passwordHash = await argon2.hash(input.password, {
    type: argon2.argon2id,
  });
  const userId = await prisma.$transaction(async (tx) => {
    await lockWorkspace(tx, inv.workspaceId);
    const ws = await tx.workspace.findUniqueOrThrow({
      where: { id: inv.workspaceId },
    });
    const count = await tx.membership.count({
      where: { workspaceId: inv.workspaceId },
    });
    if (count >= SEAT_LIMITS[ws.plan]) throw conflict("No seats available");
    await claim(tx, inv.id);
    const user = await tx.user.create({
      data: {
        email: inv.email,
        name: input.name,
        passwordHash,
        emailVerifiedAt: new Date(),
      },
    });
    await tx.membership.create({
      data: { userId: user.id, workspaceId: inv.workspaceId, role: inv.role },
    });
    return user.id;
  });
  await auditAs(
    { workspaceId: inv.workspaceId, userId, role: inv.role },
    "team.member_joined",
    "User",
    userId,
  );
  return { email: inv.email };
}

/** A signed-in user may only accept an invitation addressed to their own email. */
export async function acceptAsExistingUser(
  token: string,
  userId: string,
): Promise<{ workspaceId: string }> {
  const inv = await resolveInvitation(token);
  if (!inv) throw notFound("Invitation");
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { email: true },
  });
  if (user.email.toLowerCase() !== inv.email.toLowerCase())
    throw forbidden("This invitation was sent to a different email address");

  await prisma.$transaction(async (tx) => {
    await lockWorkspace(tx, inv.workspaceId);
    const ws = await tx.workspace.findUniqueOrThrow({
      where: { id: inv.workspaceId },
    });
    const count = await tx.membership.count({
      where: { workspaceId: inv.workspaceId },
    });
    if (count >= SEAT_LIMITS[ws.plan]) throw conflict("No seats available");
    await claim(tx, inv.id);
    await tx.membership.upsert({
      where: { userId_workspaceId: { userId, workspaceId: inv.workspaceId } },
      update: {},
      create: { userId, workspaceId: inv.workspaceId, role: inv.role },
    });
  });
  await auditAs(
    { workspaceId: inv.workspaceId, userId, role: inv.role },
    "team.member_joined",
    "User",
    userId,
  );
  return { workspaceId: inv.workspaceId };
}
