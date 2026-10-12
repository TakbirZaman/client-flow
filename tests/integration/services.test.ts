import { beforeAll, afterAll, describe, it, expect, vi } from "vitest";
import { prisma, withTenant } from "@/lib/db";
import { redis } from "@/lib/redis";
import { registerAccount, authenticate } from "@/features/auth/service";
import {
  beginTwoFactorSetup,
  getTwoFactorStatus,
  confirmTwoFactorSetup,
  createPendingToken,
  completeTwoFactorLogin,
} from "@/features/auth/two-factor";
import { hotp, base32Decode, stepAt } from "@/lib/totp";
import { createClient } from "@/features/clients/service";
import { createProject, createTask } from "@/features/projects/service";
import {
  createInvoice,
  sendInvoice,
  recordStripePayment,
} from "@/features/invoices/service";
import { inviteMember, acceptAsNewUser } from "@/features/team/service";
import {
  createProposal,
  sendProposal,
  signProposal,
} from "@/features/proposals/service";
import {
  transferOwnership,
  setCapacity,
  allocate,
  analytics,
} from "@/features/operations/service";
import {
  issueMobileSession,
  resolveMobileSession,
} from "@/features/mobile/service";
import { saveBranding } from "@/features/branding/service";
import {
  saveTemplate,
  publishTemplate,
  installTemplate,
} from "@/features/templates/service";
import { upload, download, removeFile } from "@/features/files/service";
import { dispatchOutbox } from "@/workers/outbox";
import { rateLimit } from "@/lib/rate-limit";
import { POST as stripeWebhook } from "@/app/api/webhooks/stripe/route";
import { getStripe } from "@/lib/stripe";
import type { WorkspaceContext } from "@/types";
vi.mock("@/workers/email", () => ({ sendEmail: vi.fn(async () => {}) }));
const enabled = Boolean(process.env.DATABASE_URL && process.env.REDIS_URL);
describe.skipIf(!enabled)(
  "service workflows against database and Redis",
  () => {
    let a: WorkspaceContext, b: WorkspaceContext;
    let clientId = "",
      projectId = "",
      invoiceId = "";
    const suffix = Date.now().toString(36);
    const password = "Passw0rd!integration";
    let email = "";
    beforeAll(async () => {
      email = `owner-${suffix}@test.dev`;
      const own = await registerAccount({
        name: "Owner",
        workspaceName: "Test Studio",
        email,
        password,
      });
      a = { ...own, role: "OWNER" };
      const other = await registerAccount({
        name: "Other",
        workspaceName: "Other Studio",
        email: `other-${suffix}@test.dev`,
        password,
      });
      b = { ...other, role: "OWNER" };
      await prisma.workspace.update({
        where: { id: a.workspaceId },
        data: { plan: "AGENCY" },
      });
    }, 20000);
    afterAll(async () => {
      await prisma.$disconnect();
      redis.disconnect();
    });
    it("uses a restricted database role", async () => {
      const r = await prisma.$queryRaw<
        { rolsuper: boolean; rolbypassrls: boolean }[]
      >`SELECT rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user`;
      expect(r[0]).toEqual({ rolsuper: false, rolbypassrls: false });
    });
    it("authenticates valid password and refuses incorrect password", async () => {
      expect((await authenticate({ email, password }))?.id).toBe(a.userId);
      expect(await authenticate({ email, password: "wrong" })).toBeNull();
    });
    it("creates tenant-scoped daily work", async () => {
      clientId = (
        await createClient(a, {
          name: "Client",
          billingEmail: `client-${suffix}@test.dev`,
          currency: "USD",
        })
      ).id;
      projectId = (
        await createProject(a, {
          clientId,
          name: "Project",
          budgetCents: 100000,
        })
      ).id;
      await createTask(a, { projectId, title: "Build it", priority: "HIGH" });
      expect(
        await withTenant(b, (tx) =>
          tx.project.findUnique({ where: { id: projectId } }),
        ),
      ).toBeNull();
      await expect(
        createProject(b, { clientId, name: "Stolen" }),
      ).rejects.toThrow();
    });
    it("creates invoice and atomically persists email + portal token", async () => {
      invoiceId = (
        await createInvoice(
          a,
          {
            clientId,
            dueDate: new Date(),
            items: [
              {
                description: "Work",
                quantity: 1,
                unitPriceCents: 10000,
                taxRateBps: 0,
              },
            ],
          },
          `invoice-${suffix}`,
        )
      ).id;
      await sendInvoice(a, invoiceId);
      const jobs = await withTenant(a, (tx) =>
        tx.outbox.findMany({ where: { kind: "email" } }),
      );
      expect(jobs).toHaveLength(1);
      expect(
        await prisma.portalLink.count({
          where: { workspaceId: a.workspaceId, clientId },
        }),
      ).toBe(1);
    });
    it("verifies Stripe signatures and makes redelivery harmless", async () => {
      const body = JSON.stringify({
        id: `evt_${suffix}`,
        type: "checkout.session.completed",
        data: {
          object: {
            metadata: { workspaceId: a.workspaceId, invoiceId },
            payment_status: "paid",
            payment_intent: `pi_${suffix}`,
            amount_total: 10000,
            currency: "usd",
          },
        },
      });
      const signature = getStripe().webhooks.generateTestHeaderString({
        payload: body,
        secret: process.env.STRIPE_WEBHOOK_SECRET!,
      });
      const request = () =>
        new Request("http://localhost/api/webhooks/stripe", {
          method: "POST",
          body,
          headers: { "stripe-signature": signature },
        });
      expect((await stripeWebhook(request())).status).toBe(200);
      expect((await stripeWebhook(request())).status).toBe(200);
      const row = await withTenant(a, (tx) =>
        tx.invoice.findUnique({
          where: { id: invoiceId },
          include: { payments: true },
        }),
      );
      expect(row?.status).toBe("PAID");
      expect(row?.payments).toHaveLength(1);
      expect(
        (
          await stripeWebhook(
            new Request("http://localhost/api/webhooks/stripe", {
              method: "POST",
              body,
              headers: { "stripe-signature": "invalid" },
            }),
          )
        ).status,
      ).toBe(400);
    });
    it("rejects mismatched payment currency", async () => {
      await expect(
        recordStripePayment({
          workspaceId: a.workspaceId,
          invoiceId,
          paymentIntentId: `pi_bad_${suffix}`,
          amountCents: 10,
          currency: "eur",
        }),
      ).rejects.toThrow();
    });
    it("signs a proposal exactly once and commits its event", async () => {
      const proposal = await createProposal(a, {
        clientId,
        title: "Proposal",
        sections: [{ heading: "Scope", body: "Build feature" }],
        items: [
          {
            description: "Build",
            quantity: 1,
            unitPriceCents: 100,
            taxRateBps: 0,
          },
        ],
      });
      await sendProposal(a, proposal.id);
      const ref = { workspaceId: a.workspaceId, proposalId: proposal.id };
      const input = {
        signerName: "Client",
        signerEmail: "client@test.dev",
        consent: true as const,
      };
      await signProposal(ref, input, { ip: "127.0.0.1", userAgent: "test" });
      await expect(
        signProposal(ref, input, { ip: "127.0.0.1", userAgent: "test" }),
      ).rejects.toThrow();
      expect(
        await withTenant(a, (tx) =>
          tx.outbox.count({
            where: {
              dedupeKey: `event-${a.workspaceId}-PROPOSAL_ACCEPTED-${proposal.id}`,
            },
          }),
        ),
      ).toBe(1);
    });
    it("stores private uploads and denies cross-workspace downloads", async () => {
      const file = new File(["%PDF-1.7 test"], "invoice.pdf", {
        type: "application/pdf",
      });
      const row = await upload(a, projectId, file);
      expect((await download(a, row.id)).bytes.toString()).toBe(
        "%PDF-1.7 test",
      );
      await expect(download(b, row.id)).rejects.toThrow();
      await removeFile(a, row.id);
    });
    it("enforces Agency branding and keeps templates private until publication", async () => {
      const brand = { name: "Test", color: "#123456", logoUrl: "" };
      await saveBranding(a, brand);
      await expect(saveBranding(b, brand)).rejects.toThrow();
      const t = await saveTemplate(a, {
        title: "Reusable",
        content: JSON.stringify({
          sections: [{ heading: "Scope", body: "Work" }],
          items: [
            {
              description: "Service",
              quantity: 1,
              unitPriceCents: 10,
              taxRateBps: 0,
            },
          ],
        }),
      });
      expect(
        await withTenant(b, (tx) =>
          tx.template.findUnique({ where: { id: t.id } }),
        ),
      ).toBeNull();
      await publishTemplate(a, t.id, "PUBLISH");
      const publicCopy = await prisma.marketplaceTemplate.findFirstOrThrow({
        where: { publisherWorkspaceId: a.workspaceId },
      });
      expect((await installTemplate(b, publicCopy.id)).workspaceId).toBe(
        b.workspaceId,
      );
    });
    it("saves capacity and reports paid revenue", async () => {
      await setCapacity(a, {
        userId: a.userId,
        costRateCents: 2500,
        weeklyCapacityHours: 30,
      });
      await allocate(a, {
        userId: a.userId,
        projectId,
        week: "2026-10-11",
        hours: 24,
      });
      const report = await analytics(a, "2026-10-11");
      expect(report.allocations[0]?.hours).toBe(24);
      expect(report.clients.find((c) => c.id === clientId)?.revenue).toBe(
        10000,
      );
    });
    it("does not report profit using a different labor currency", async () => {
      await withTenant(a, async (tx) => {
        const task = await tx.task.findFirstOrThrow({ where: { projectId } });
        await tx.timeEntry.create({
          data: {
            workspaceId: a.workspaceId,
            taskId: task.id,
            userId: a.userId,
            startedAt: new Date(),
            durationSec: 3600,
          },
        });
      });
      await setCapacity(a, {
        userId: a.userId,
        costRateCents: 2500,
        costCurrency: "EUR",
        weeklyCapacityHours: 30,
      });
      const report = await analytics(a, "2026-10-11");
      expect(report.clients.find((c) => c.id === clientId)).toMatchObject({
        currencyMismatch: true,
        cost: null,
        profit: null,
        margin: null,
      });
      await setCapacity(a, {
        userId: a.userId,
        costRateCents: 2500,
        costCurrency: "USD",
        weeklyCapacityHours: 30,
      });
      const corrected = await analytics(a, "2026-10-11");
      expect(corrected.clients.find((c) => c.id === clientId)).toMatchObject({
        currencyMismatch: false,
        cost: 2500,
        profit: 7500,
      });
    });
    it("enforces TOTP, rejects replay and consumes recovery codes once", async () => {
      await beginTwoFactorSetup(a.userId);
      const status = await getTwoFactorStatus(a.userId);
      expect(status.setup).not.toBeNull();
      const code = hotp(base32Decode(status.setup!.secret), stepAt(Date.now()));
      const codes = await confirmTwoFactorSetup(a.userId, code);
      expect(codes).toHaveLength(8);
      expect(await authenticate({ email, password })).toBeNull();
      const pending = createPendingToken(a.userId);
      expect(await completeTwoFactorLogin(pending, code)).toBeNull();
      expect((await completeTwoFactorLogin(pending, codes[0]!))?.id).toBe(
        a.userId,
      );
      expect(await completeTwoFactorLogin(pending, codes[0]!)).toBeNull();
    });
    it("accepts invitations once and transfers ownership atomically", async () => {
      const inviteEmail = `invite-${suffix}@test.dev`;
      await inviteMember(a, { email: inviteEmail, role: "MEMBER" });
      const rows = await withTenant(a, (tx) =>
        tx.outbox.findMany({ where: { kind: "email" } }),
      );
      const payload = rows
        .map((r) => r.payload as { to: string; html: string })
        .find((r) => r.to === inviteEmail)!;
      const token = payload.html.match(/\/invite\/([A-Za-z0-9_-]+)/)![1]!;
      await acceptAsNewUser(token, { name: "Invited", password });
      await expect(
        acceptAsNewUser(token, { name: "Twice", password }),
      ).rejects.toThrow();
      const member = await prisma.user.findUniqueOrThrow({
        where: { email: inviteEmail },
      });
      const mobileToken = await issueMobileSession(a.userId, a.workspaceId);
      expect((await resolveMobileSession(mobileToken!))?.role).toBe("OWNER");
      await transferOwnership(a, {
        userId: member.id,
        password,
        confirmation: "TRANSFER",
      });
      expect((await resolveMobileSession(mobileToken!))?.role).toBe("ADMIN");
      await expect(
        transferOwnership(a, {
          userId: a.userId,
          password,
          confirmation: "TRANSFER",
        }),
      ).rejects.toThrow();
      expect(
        await prisma.membership.count({
          where: { workspaceId: a.workspaceId, role: "OWNER" },
        }),
      ).toBe(1);
    });
    it("dispatches durable jobs without external email calls", async () => {
      expect(await dispatchOutbox()).toBeGreaterThan(0);
      expect(
        await withTenant(a, (tx) =>
          tx.outbox.count({ where: { completedAt: null } }),
        ),
      ).toBe(0);
    });
    it("uses real Redis to enforce limits", async () => {
      const key = `integration-${suffix}`;
      expect((await rateLimit(key, 1, 60)).ok).toBe(true);
      expect((await rateLimit(key, 1, 60)).ok).toBe(false);
    });
  },
);
