// src/features/automations/engine.ts
import { prisma, withTenant } from "@/lib/db";
import { logger } from "@/lib/logger";
import { putEmail } from "@/lib/outbox";
import { type AutomationEvent } from "@/lib/queue";
import { actionSchema, conditionSchema } from "@/features/automations/schemas";
import {
  evaluateConditions,
  renderBodyHtml,
  renderSubject,
} from "@/features/automations/template";
import { z } from "zod";
import type { WorkspaceContext } from "@/types";

const MAX_RECIPIENTS = 10;

async function teamEmails(workspaceId: string): Promise<string[]> {
  const members = await prisma.membership.findMany({
    where: { workspaceId, role: { in: ["OWNER", "ADMIN"] } },
    select: { user: { select: { email: true } } },
    take: MAX_RECIPIENTS,
  });
  return members.map((m) => m.user.email);
}

/**
 * Worker entry point. For each enabled automation on this trigger:
 * evaluate conditions -> claim the (automation, entity) slot -> queue the emails.
 * The claim and the queued emails share one transaction: if queuing fails, the claim rolls
 * back and BullMQ's retry can try again. createMany + skipDuplicates makes a redelivered
 * event a no-op, so a customer never gets the same automation email twice.
 */
export async function processAutomationEvent(
  event: AutomationEvent,
): Promise<number> {
  const ctx: WorkspaceContext = {
    workspaceId: event.workspaceId,
    userId: "system:automation",
    role: "OWNER",
  };

  return withTenant(ctx, async (tx) => {
    const automations = await tx.automation.findMany({
      where: {
        workspaceId: event.workspaceId,
        trigger: event.trigger,
        enabled: true,
      },
    });

    let fired = 0;
    for (const automation of automations) {
      const conditions = z
        .array(conditionSchema)
        .safeParse(automation.conditionsJson);
      const actions = z.array(actionSchema).safeParse(automation.actionsJson);
      if (!conditions.success || !actions.success) {
        logger.warn(
          { automationId: automation.id },
          "skipping automation with invalid stored definition",
        );
        continue;
      }
      if (!evaluateConditions(conditions.data, event.payload)) continue;

      const { count } = await tx.automationRun.createMany({
        data: [
          {
            workspaceId: event.workspaceId,
            automationId: automation.id,
            entityId: event.entityId,
            actions: actions.data.length,
          },
        ],
        skipDuplicates: true,
      });
      if (count === 0) continue; // already ran for this entity

      for (const action of actions.data) {
        const recipients =
          action.to === "CLIENT"
            ? [event.clientEmail]
            : await teamEmails(event.workspaceId);
        for (const to of recipients) {
          await putEmail(
            event.workspaceId,
            {
              to,
              subject: renderSubject(action.subject, event.payload),
              html: renderBodyHtml(action.body, event.payload),
            },
            tx,
          );
        }
      }
      fired += 1;
    }
    return fired;
  });
}
