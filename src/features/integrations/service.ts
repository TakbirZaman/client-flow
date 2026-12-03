import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { prisma, withTenant } from "@/lib/db";
import { assertManager, lockWorkspace } from "@/lib/manage";
import { getConfig } from "@/lib/config";
import { encryptField, decryptField } from "@/lib/crypto";
import { conflict, forbidden, notFound } from "@/lib/errors";
import { audit } from "@/lib/audit";
import { credentials, providers, type Provider } from "./providers";
import type { WorkspaceContext } from "@/types";
const redirectUri = (p: Provider) =>
  `${getConfig().APP_URL}/api/integrations/${p}/callback`;
const tokenSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().optional(),
  expires_in: z.number().optional(),
  team: z.object({ id: z.string() }).optional(),
});
export async function startOAuth(ctx: WorkspaceContext, p: Provider) {
  await assertManager(ctx);
  const c = credentials(p);
  if (!c.id || !c.secret)
    throw conflict("Provider credentials are not configured");
  await prisma.oAuthState.deleteMany({ where: { expiresAt: { lte: new Date() } } });
  const state = randomBytes(32).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  await prisma.oAuthState.create({
    data: {
      id: state,
      workspaceId: ctx.workspaceId,
      userId: ctx.userId,
      provider: p,
      verifier,
      expiresAt: new Date(Date.now() + 600000),
    },
  });
  const u = new URL(providers[p].authorize);
  const scope = process.env[`${p.toUpperCase()}_SCOPES`] ?? providers[p].scope;
  u.search = new URLSearchParams({
    client_id: c.id,
    redirect_uri: redirectUri(p),
    response_type: "code",
    scope,
    state,
  }).toString();
  if (providers[p].pkce) {
    u.searchParams.set(
      "code_challenge",
      createHash("sha256").update(verifier).digest("base64url"),
    );
    u.searchParams.set("code_challenge_method", "S256");
  }
  if (p === "google") {
    u.searchParams.set("access_type", "offline");
    u.searchParams.set("prompt", "consent");
  }
  return u.toString();
}
async function tokens(p: Provider, params: Record<string, string>) {
  const c = credentials(p);
  if (!c.id || !c.secret) throw conflict("Provider not configured");
  const body = new URLSearchParams(params);
  const headers: Record<string, string> = {
    "Content-Type": "application/x-www-form-urlencoded",
    Accept: "application/json",
  };
  if (providers[p].basic)
    headers.Authorization = `Basic ${Buffer.from(`${c.id}:${c.secret}`).toString("base64")}`;
  else {
    body.set("client_id", c.id);
    body.set("client_secret", c.secret);
  }
  const res = await fetch(providers[p].token, {
    method: "POST",
    headers,
    body,
    signal: AbortSignal.timeout(10000),
    cache: "no-store",
    redirect: "error",
  });
  if (!res.ok) throw conflict(`Provider token exchange failed (${res.status})`);
  const raw: unknown = await res.json();
  const parsed = tokenSchema.safeParse(raw);
  if (!parsed.success)
    throw conflict("Provider rejected authorization; reconnect");
  return parsed.data;
}
export async function finishOAuth(
  ctx: WorkspaceContext,
  p: Provider,
  state: string,
  code: string,
  realmId: string | null,
) {
  await assertManager(ctx);
  const pending = await prisma.oAuthState.findUnique({ where: { id: state } });
  if (
    !pending ||
    pending.workspaceId !== ctx.workspaceId ||
    pending.userId !== ctx.userId ||
    pending.provider !== p ||
    pending.expiresAt < new Date()
  )
    throw forbidden("Invalid or expired authorization state");
  const claimed = await prisma.oAuthState.deleteMany({
    where: {
      id: state,
      workspaceId: ctx.workspaceId,
      userId: ctx.userId,
      provider: p,
      expiresAt: { gt: new Date() },
    },
  });
  if (!claimed.count) throw forbidden("Authorization already used");
  const t = await tokens(p, {
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri(p),
    ...(providers[p].pkce ? { code_verifier: pending.verifier } : {}),
  });
  let accountId =
    p === "quickbooks"
      ? z.string().regex(/^\d+$/).parse(realmId)
      : (t.team?.id ?? null);
  if (p === "xero") {
    const r = await fetch("https://api.xero.com/connections", {
      headers: { Authorization: `Bearer ${t.access_token}` },
      signal: AbortSignal.timeout(10000),
      cache: "no-store",
      redirect: "error",
    });
    if (!r.ok) throw conflict("Could not retrieve Xero organisations");
    const tenants = z
      .array(z.object({ tenantId: z.string() }))
      .parse(await r.json());
    if (tenants.length === 1) accountId = tenants[0]!.tenantId;
  }
  await withTenant(ctx, async (tx) => {
    const data = {
      tokenEnc: encryptField(t.access_token),
      refreshEnc: t.refresh_token ? encryptField(t.refresh_token) : null,
      expiresAt: t.expires_in
        ? new Date(Date.now() + t.expires_in * 1000)
        : null,
      accountId,
    };
    await tx.integration.upsert({
      where: {
        workspaceId_provider: { workspaceId: ctx.workspaceId, provider: p },
      },
      create: { workspaceId: ctx.workspaceId, provider: p, ...data },
      update: data,
    });
    await audit(tx, ctx, "integration.connected", "Integration", p);
  });
}
async function access(ctx: WorkspaceContext, p: Provider) {
  await assertManager(ctx);
  // Serialize rotating refresh tokens for all processes using the same workspace.
  return prisma.$transaction(
    async (tx) => {
      await lockWorkspace(tx, ctx.workspaceId);
      await tx.$executeRaw`SELECT set_config('app.workspace_id', ${ctx.workspaceId}, true)`;
      const row = await tx.integration.findUnique({
        where: {
          workspaceId_provider: { workspaceId: ctx.workspaceId, provider: p },
        },
      });
      if (!row) throw notFound("Integration");
      if (!row.expiresAt || row.expiresAt.getTime() > Date.now() + 60000)
        return { token: decryptField(row.tokenEnc), accountId: row.accountId };
      if (!row.refreshEnc) throw conflict("Connection expired; reconnect");
      const t = await tokens(p, {
        grant_type: "refresh_token",
        refresh_token: decryptField(row.refreshEnc),
      });
      await tx.integration.update({
        where: { id: row.id },
        data: {
          tokenEnc: encryptField(t.access_token),
          refreshEnc: t.refresh_token
            ? encryptField(t.refresh_token)
            : row.refreshEnc,
          expiresAt: t.expires_in
            ? new Date(Date.now() + t.expires_in * 1000)
            : null,
        },
      });
      return { token: t.access_token, accountId: row.accountId };
    },
    { timeout: 20000 },
  );
}
async function providerRequest(
  url: string,
  token: string,
  extra: Record<string, string> = {},
  body?: unknown,
) {
  const r = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
      ...extra,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
    redirect: "error",
  });
  if (!r.ok) throw conflict(`Provider request failed (${r.status})`);
  const value: unknown = await r.json();
  return value;
}
export async function previewIntegration(
  ctx: WorkspaceContext,
  p: Provider,
): Promise<unknown> {
  const { token, accountId } = await access(ctx, p);
  if (p === "google")
    return providerRequest(
      `https://www.googleapis.com/calendar/v3/calendars/primary/events?singleEvents=true&orderBy=startTime&maxResults=25&timeMin=${encodeURIComponent(new Date().toISOString())}`,
      token,
    );
  if (p === "slack")
    return providerRequest(
      "https://slack.com/api/conversations.list?limit=50&exclude_archived=true",
      token,
    );
  if (p === "quickbooks") {
    if (!accountId) throw conflict("Reconnect to select a QuickBooks company");
    const host =
      process.env.QUICKBOOKS_ENV === "production"
        ? "quickbooks.api.intuit.com"
        : "sandbox-quickbooks.api.intuit.com";
    return providerRequest(
      `https://${host}/v3/company/${encodeURIComponent(accountId)}/query?query=${encodeURIComponent("select * from Invoice maxresults 25")}`,
      token,
    );
  }
  if (p === "xero")
    return accountId
      ? providerRequest(
          "https://api.xero.com/api.xro/2.0/Invoices?page=1",
          token,
          { "Xero-tenant-id": accountId },
        )
      : providerRequest("https://api.xero.com/connections", token);
  const me = z
    .object({ resource: z.object({ uri: z.string().url() }) })
    .parse(await providerRequest("https://api.calendly.com/users/me", token));
  return providerRequest(
    `https://api.calendly.com/scheduled_events?user=${encodeURIComponent(me.resource.uri)}&status=active&count=25&min_start_time=${encodeURIComponent(new Date().toISOString())}`,
    token,
  );
}
export async function selectXeroTenant(ctx: WorkspaceContext, id: string) {
  const { token } = await access(ctx, "xero");
  const tenants = z
    .array(z.object({ tenantId: z.string() }))
    .parse(await providerRequest("https://api.xero.com/connections", token));
  if (!tenants.some((t) => t.tenantId === id))
    throw forbidden("Choose an authorized Xero organisation");
  await withTenant(ctx, (tx) =>
    tx.integration.update({
      where: {
        workspaceId_provider: {
          workspaceId: ctx.workspaceId,
          provider: "xero",
        },
      },
      data: { accountId: id },
    }),
  );
}
export async function slackMessage(ctx: WorkspaceContext, raw: unknown) {
  const input = z
    .object({
      channel: z.string().regex(/^[CG][A-Z0-9]+$/),
      text: z.string().trim().min(1).max(3000),
    })
    .parse(raw);
  const { token } = await access(ctx, "slack");
  const res = z
    .object({ ok: z.boolean() })
    .parse(
      await providerRequest(
        "https://slack.com/api/chat.postMessage",
        token,
        {},
        input,
      ),
    );
  if (!res.ok)
    throw conflict(
      "Slack rejected the message. Check channel membership and scopes",
    );
  await withTenant(ctx, (tx) =>
    audit(tx, ctx, "integration.slack_sent", "Integration", "slack"),
  );
}
export async function disconnect(ctx: WorkspaceContext, p: Provider) {
  await assertManager(ctx);
  await withTenant(ctx, async (tx) => {
    await tx.integration.deleteMany({ where: { provider: p } });
    await audit(tx, ctx, "integration.disconnected", "Integration", p);
  });
}
