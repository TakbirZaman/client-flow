// src/features/automations/service.ts
import type { AutomationTrigger } from "@prisma/client";
import { z } from "zod";
import { withTenant } from "@/lib/db";
import { assertCan } from "@/lib/permissions";
import { audit } from "@/lib/audit";
import { conflict, notFound } from "@/lib/errors";
import {
  actionSchema,
  conditionSchema,
  type CreateAutomationInput,
} from "@/features/automations/schemas";
import type { WorkspaceContext } from "@/types";

const MAX_AUTOMATIONS = 20;

export interface AutomationDto {
  id: string;
  name: string;
  trigger: AutomationTrigger;
  enabled: boolean;
  minAmountCents: number | null;
  recipients: ("CLIENT" | "TEAM")[];
  subject: string;
  runCount: number;
}

export async function listAutomations(
  ctx: WorkspaceContext,
): Promise<AutomationDto[]> {
  assertCan(ctx, "automation:manage");
  return withTenant(ctx, async (tx) => {
    const rows = await tx.automation.findMany({
      where: { workspaceId: ctx.workspaceId },
      orderBy: { createdAt: "desc" },
      include: { _count: { select: { runs: true } } }, // single query, no N+1
    });
    return rows.map((r) => {
      const conditions = z.array(conditionSchema).safeParse(r.conditionsJson);
      const actions = z.array(actionSchema).safeParse(r.actionsJson);
      const min = conditions.success
        ? conditions.data.find((c) => c.op === "gte" || c.op === "gt")
        : undefined;
      return {
        id: r.id,
        name: r.name,
        trigger: r.trigger,
        enabled: r.enabled,
        minAmountCents: min?.value ?? null,
        recipients: actions.success ? actions.data.map((a) => a.to) : [],
        subject: actions.success ? (actions.data[0]?.subject ?? "") : "",
        runCount: r._count.runs,
      };
    });
  });
}

export async function createAutomation(
  ctx: WorkspaceContext,
  input: CreateAutomationInput,
): Promise<{ id: string }> {
  assertCan(ctx, "automation:manage");
  return withTenant(ctx, async (tx) => {
    const existing = await tx.automation.count({
      where: { workspaceId: ctx.workspaceId },
    });
    if (existing >= MAX_AUTOMATIONS)
      throw conflict(`You can have up to ${MAX_AUTOMATIONS} automations`);
    const automation = await tx.automation.create({
      data: {
        workspaceId: ctx.workspaceId,
        name: input.name,
        trigger: input.trigger,
        conditionsJson: input.conditions,
        actionsJson: input.actions,
      },
    });
    await audit(tx, ctx, "automation.create", "Automation", automation.id, {
      trigger: input.trigger,
    });
    return { id: automation.id };
  });
}

export async function setAutomationEnabled(
  ctx: WorkspaceContext,
  id: string,
  enabled: boolean,
): Promise<void> {
  assertCan(ctx, "automation:manage");
  await withTenant(ctx, async (tx) => {
    const { count } = await tx.automation.updateMany({
      where: { id, workspaceId: ctx.workspaceId },
      data: { enabled },
    });
    if (count === 0) throw notFound("Automation");
    await audit(
      tx,
      ctx,
      enabled ? "automation.enable" : "automation.disable",
      "Automation",
      id,
    );
  });
}

export async function deleteAutomation(
  ctx: WorkspaceContext,
  id: string,
): Promise<void> {
  assertCan(ctx, "automation:manage");
  await withTenant(ctx, async (tx) => {
    const { count } = await tx.automation.deleteMany({
      where: { id, workspaceId: ctx.workspaceId },
    });
    if (count === 0) throw notFound("Automation");
    await audit(tx, ctx, "automation.delete", "Automation", id);
  });
}
