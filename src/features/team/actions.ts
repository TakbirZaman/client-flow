// src/features/team/actions.ts
"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { AuthError } from "next-auth";
import { z } from "zod";
import { auth, signIn } from "@/lib/auth";
import { formString, runAction } from "@/lib/action";
import { prisma } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import { requireContext } from "@/lib/session";
import { acceptNewUserSchema, inviteSchema } from "@/features/team/schemas";
import {
  acceptAsExistingUser,
  acceptAsNewUser,
  changeMemberRole,
  inviteMember,
  removeMember,
  revokeInvitation,
} from "@/features/team/service";
import type { ActionState } from "@/types";

export async function inviteMemberAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    const ctx = await requireContext();
    await inviteMember(
      ctx,
      inviteSchema.parse({
        email: formString(formData, "email"),
        role: formString(formData, "role"),
      }),
    );
    revalidatePath("/settings/team");
    return undefined;
  });
}

export async function revokeInvitationAction(
  formData: FormData,
): Promise<void> {
  await runAction(async () => {
    await revokeInvitation(await requireContext(), formString(formData, "id"));
    revalidatePath("/settings/team");
    return undefined;
  });
}

export async function removeMemberAction(formData: FormData): Promise<void> {
  await runAction(async () => {
    await removeMember(
      await requireContext(),
      formString(formData, "membershipId"),
    );
    revalidatePath("/settings/team");
    return undefined;
  });
}

export async function changeRoleAction(formData: FormData): Promise<void> {
  await runAction(async () => {
    const role = z
      .enum(["ADMIN", "MEMBER", "FINANCE"])
      .parse(formString(formData, "role"));
    await changeMemberRole(
      await requireContext(),
      formString(formData, "membershipId"),
      role,
    );
    revalidatePath("/settings/team");
    return undefined;
  });
}

/** Public: new person accepts and sets a password. Rate limited per IP. */
export async function acceptNewUserAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ip =
    (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown";
  const password = formString(formData, "password");
  let email = "";
  const state = await runAction(async () => {
    const limit = await rateLimit(`invite-accept:${ip}`, 10, 60);
    if (!limit.ok) throw new Error("rate limited");
    const input = acceptNewUserSchema.parse({
      name: formString(formData, "name"),
      password,
    });
    email = (await acceptAsNewUser(formString(formData, "token"), input)).email;
    return undefined;
  });
  if (!state?.ok) return state;
  try {
    await signIn("credentials", { email, password, redirectTo: "/dashboard" });
  } catch (error) {
    if (error instanceof AuthError)
      return { ok: false, message: "Account created. Please sign in." };
    throw error;
  }
  return null;
}

/** Signed-in user accepts an invite for their own email, then lands in that workspace. */
export async function acceptExistingUserAction(
  formData: FormData,
): Promise<void> {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  let workspaceId: string | undefined;
  await runAction(async () => {
    workspaceId = (
      await acceptAsExistingUser(formString(formData, "token"), session.user.id)
    ).workspaceId;
    return undefined;
  });
  if (workspaceId) {
    await setWorkspaceCookie(workspaceId);
    redirect("/dashboard");
  }
}

async function setWorkspaceCookie(workspaceId: string): Promise<void> {
  (await cookies()).set("cf_workspace", workspaceId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 365,
    path: "/",
  });
}

export async function switchWorkspaceAction(formData: FormData): Promise<void> {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const workspaceId = formString(formData, "workspaceId");
  // Only switch to a workspace the user actually belongs to.
  const membership = await prisma.membership.findUnique({
    where: { userId_workspaceId: { userId: session.user.id, workspaceId } },
    select: { id: true },
  });
  if (membership) await setWorkspaceCookie(workspaceId);
  redirect("/dashboard");
}
