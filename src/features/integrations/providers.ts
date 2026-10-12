import { z } from "zod";
export const providerSchema = z.enum([
  "google",
  "slack",
  "quickbooks",
  "xero",
  "calendly",
]);
export type Provider = z.infer<typeof providerSchema>;
export const providers: Record<
  Provider,
  {
    label: string;
    authorize: string;
    token: string;
    scope: string;
    basic: boolean;
    pkce: boolean;
  }
> = {
  google: {
    label: "Google Calendar",
    authorize: "https://accounts.google.com/o/oauth2/v2/auth",
    token: "https://oauth2.googleapis.com/token",
    scope: "https://www.googleapis.com/auth/calendar.events.readonly",
    basic: false,
    pkce: true,
  },
  slack: {
    label: "Slack",
    authorize: "https://slack.com/oauth/v2/authorize",
    token: "https://slack.com/api/oauth.v2.access",
    scope: "chat:write,channels:read",
    basic: false,
    pkce: false,
  },
  quickbooks: {
    label: "QuickBooks",
    authorize: "https://appcenter.intuit.com/connect/oauth2",
    token: "https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer",
    scope: "com.intuit.quickbooks.accounting",
    basic: true,
    pkce: false,
  },
  xero: {
    label: "Xero",
    authorize: "https://login.xero.com/identity/connect/authorize",
    token: "https://identity.xero.com/connect/token",
    scope:
      "offline_access accounting.transactions.read accounting.contacts.read",
    basic: true,
    pkce: false,
  },
  calendly: {
    label: "Calendly",
    authorize: "https://auth.calendly.com/oauth/authorize",
    token: "https://auth.calendly.com/oauth/token",
    scope: "users:read scheduled_events:read",
    basic: true,
    pkce: true,
  },
};
export function credentials(p: Provider) {
  const prefix = p.toUpperCase();
  return {
    id: process.env[`${prefix}_CLIENT_ID`],
    secret: process.env[`${prefix}_CLIENT_SECRET`],
  };
}
