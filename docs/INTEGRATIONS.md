# Integration setup and boundaries

Register provider applications yourself and keep secrets in the deployment environment. Set `APP_URL` to the canonical HTTPS application origin. Callback URLs are exactly:

`APP_URL/api/integrations/{provider}/callback`

Provider names: `google`, `slack`, `quickbooks`, `xero`, `calendly`.

| Provider | Environment variables | Implemented behavior |
|---|---|---|
| Google | GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET | OAuth with PKCE/offline refresh; upcoming primary-calendar events (read-only) |
| Slack | SLACK_CLIENT_ID, SLACK_CLIENT_SECRET | OAuth bot install; public channels; human-approved message to a channel the bot can access |
| QuickBooks | QUICKBOOKS_CLIENT_ID, QUICKBOOKS_CLIENT_SECRET, QUICKBOOKS_ENV | OAuth with realm binding and rotating refresh; read recent invoices. Sandbox default; set QUICKBOOKS_ENV=production explicitly |
| Xero | XERO_CLIENT_ID, XERO_CLIENT_SECRET | OAuth/refresh; explicit tenant selection when multiple organisations are authorized; read recent invoices |
| Calendly | CALENDLY_CLIENT_ID, CALENDLY_CLIENT_SECRET | OAuth with PKCE; current user and upcoming scheduled events |
| Zapier | Workspace API key + Zapier Catch Hook URL | Outgoing event triggers through Webhooks; REST API actions through Webhooks by Zapier |

This is not a published Zapier app. Accounting connections do not reconcile, import, or synchronize books automatically. Calendly scheduling stays in Calendly. Provider application review and granted scopes are required before production use. `PROVIDER_SCOPES` can override configured scopes where provider registrations require it.

Access and refresh tokens are encrypted with FIELD_ENCRYPTION_KEY. OAuth state is single-use, ten-minute, and bound to provider, user and active workspace. PKCE is used for Google and Calendly. Local disconnect deletes saved credentials; revoke the application in the provider’s settings to remove upstream authorization.

## Outgoing webhooks

Add a public HTTPS destination in Settings → Webhooks. The signing secret is displayed once. Events: `INVOICE_PAID`, `INVOICE_OVERDUE`, `PROPOSAL_ACCEPTED`.

Headers: `X-ClientFlow-Id`, `X-ClientFlow-Timestamp`, `X-ClientFlow-Signature: v1=<hex>`.
Verify HMAC-SHA256 of `timestamp + "." + exact_raw_request_body` using the signing secret. Use constant-time comparison, enforce a recent timestamp (for example five minutes), then deduplicate the header delivery ID. The JSON body also has the stable business event ID. Return a 2xx status only after accepting the event durably. Eight attempts use exponential backoff; the UI exposes failures and manual retry. Redirects are not followed. Deleting an endpoint cancels its pending deliveries.

## Other providers

Stripe Connect needs platform test/live keys, a signing secret, and completed connected-account onboarding. Subscribe to checkout.session.completed, checkout.session.async_payment_succeeded and account.updated. Test duplicate webhook delivery and delayed payment methods. Refund and dispute reconciliation is not implemented.

Resend requires a verified sending domain and API key. AI requires an Anthropic key. No messages or payments were sent to live services during local verification.

## Official references consulted

- https://developers.google.com/identity/protocols/oauth2/web-server
- https://api.slack.com/authentication/oauth-v2
- https://developer.intuit.com/app/developer/qbo/docs/develop/authentication-and-authorization/oauth-2.0
- https://developer.xero.com/documentation/guides/oauth2/auth-flow/
- https://developer.xero.com/documentation/guides/oauth2/tenants/
- https://developer.calendly.com/docs/authentication/creating-an-oauth-app
- https://developer.calendly.com/docs/authentication/scopes
- https://platform.claude.com/docs/en/about-claude/pricing
