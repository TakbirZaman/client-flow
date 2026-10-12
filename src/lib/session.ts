// src/lib/session.ts
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { AppError, forbidden, unauthorized } from "@/lib/errors";
import type { WorkspaceContext } from "@/types";

/** Resolves the caller's WorkspaceContext from the session + active-workspace cookie. */
export const requireContext = cache(async (): Promise<WorkspaceContext> => {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) throw unauthorized();

  const memberships = await prisma.membership.findMany({
    where: { userId },
    orderBy: { createdAt: "asc" },
    select: { workspaceId: true, role: true },
  });
  const wanted = (await cookies()).get("cf_workspace")?.value;
  const active =
    memberships.find((m) => m.workspaceId === wanted) ?? memberships[0];
  if (!active) throw forbidden("You are not a member of any workspace");
  return { userId, workspaceId: active.workspaceId, role: active.role };
});

/** For pages/layouts: unauthenticated users go to /login instead of seeing an error. */
export async function requireContextOrRedirect(): Promise<WorkspaceContext> {
  try {
    return await requireContext();
  } catch (error) {
    if (error instanceof AppError && error.code === "UNAUTHORIZED")
      redirect("/login");
    throw error;
  }
}
