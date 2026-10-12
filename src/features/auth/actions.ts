// src/features/auth/actions.ts
"use server";

import { headers } from "next/headers";
import { rateLimit } from "@/lib/rate-limit";
import { AuthError } from "next-auth";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { signIn, signOut } from "@/lib/auth";
import { formString, runAction } from "@/lib/action";
import { requireContext } from "@/lib/session";
import { loginSchema, signupSchema } from "@/features/auth/schemas";
import { registerAccount, verifyPassword } from "@/features/auth/service";
import {
  beginTwoFactorSetup,
  confirmTwoFactorSetup,
  createPendingToken,
  disableTwoFactor,
  userHasTwoFactor,
} from "@/features/auth/two-factor";
import type { ActionState } from "@/types";

const PENDING_COOKIE = "cf_2fa";

/** Only same-site invite links are allowed as post-login destinations (no open redirect). */
function safeNext(value: string): string {
  return /^\/invite\/[A-Za-z0-9_-]{10,100}$/.test(value) ? value : "/dashboard";
}

export async function loginAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = loginSchema.safeParse({
    email: formString(formData, "email"),
    password: formString(formData, "password"),
  });
  if (!parsed.success)
    return { ok: false, message: "Enter a valid email and password" };
  const redirectTo = safeNext(formString(formData, "next"));

  if (await userHasTwoFactor(parsed.data.email)) {
    const user = await verifyPassword(parsed.data);
    if (!user) return { ok: false, message: "Invalid email or password" };
    (await cookies()).set(PENDING_COOKIE, createPendingToken(user.id), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 300,
      path: "/login",
    });
    redirect(
      redirectTo === "/dashboard"
        ? "/login/verify"
        : `/login/verify?next=${encodeURIComponent(redirectTo)}`,
    );
  }

  try {
    await signIn("credentials", { ...parsed.data, redirectTo });
  } catch (error) {
    if (error instanceof AuthError)
      return { ok: false, message: "Invalid email or password" };
    throw error; // NEXT_REDIRECT must propagate
  }
  return null;
}

export async function verifyTwoFactorLoginAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const pending = (await cookies()).get(PENDING_COOKIE)?.value;
  if (!pending) redirect("/login");
  try {
    await signIn("totp", {
      pending,
      code: formString(formData, "code"),
      redirectTo: safeNext(formString(formData, "next")),
    });
  } catch (error) {
    if (error instanceof AuthError)
      return {
        ok: false,
        message:
          "Invalid or expired code. Try again, or sign in from the start.",
      };
    (await cookies()).delete({ name: PENDING_COOKIE, path: "/login" });
    throw error;
  }
  return null;
}

export async function signupAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ip =
    (await headers()).get("x-forwarded-for")?.split(",")[0] ?? "unknown";
  if (!(await rateLimit(`signup:${ip}`, 5, 3600)).ok)
    return {
      ok: false,
      message: "Too many sign-up attempts. Try again later.",
    };
  const input = {
    name: formString(formData, "name"),
    workspaceName: formString(formData, "workspaceName"),
    email: formString(formData, "email"),
    password: formString(formData, "password"),
  };
  const state = await runAction(async () => {
    await registerAccount(signupSchema.parse(input));
    return undefined;
  });
  if (!state?.ok) return state;
  try {
    await signIn("credentials", {
      email: input.email,
      password: input.password,
      redirectTo: "/dashboard",
    });
  } catch (error) {
    if (error instanceof AuthError)
      return { ok: false, message: "Account created, please sign in" };
    throw error;
  }
  return null;
}

export async function logoutAction(): Promise<void> {
  await signOut({ redirectTo: "/login" });
}

// ---------- two-factor settings ----------

export async function startTwoFactorAction(): Promise<void> {
  await runAction(async () => {
    const ctx = await requireContext();
    await beginTwoFactorSetup(ctx.userId);
    revalidatePath("/settings/security");
    return undefined;
  });
}

export async function confirmTwoFactorAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  let codes: string[] = [];
  const state = await runAction(async () => {
    const ctx = await requireContext();
    codes = await confirmTwoFactorSetup(
      ctx.userId,
      formString(formData, "code"),
    );
    return undefined; // no revalidate: the recovery codes must stay on screen
  });
  if (state?.ok) {
    return {
      ok: true,
      message: `Two-factor is on. Save these recovery codes now, they will not be shown again: ${codes.join("  ")}`,
    };
  }
  return state;
}

export async function disableTwoFactorAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const state = await runAction(async () => {
    const ctx = await requireContext();
    await disableTwoFactor(ctx.userId, formString(formData, "code"));
    revalidatePath("/settings/security");
    return undefined;
  });
  return state?.ok
    ? { ok: true, message: "Two-factor authentication is off." }
    : state;
}
