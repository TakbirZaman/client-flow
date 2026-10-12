import nextEnv from '@next/env';
nextEnv.loadEnvConfig(process.cwd(), false);
const failures = [];
const warnings = [];
const placeholder = value => !value || /your[-_.]|example\.|changeme|placeholder|replace[-_]/i.test(value);
for (const key of ['APP_HOST', 'ACME_EMAIL', 'EMAIL_FROM']) if (placeholder(process.env[key])) failures.push(`${key}: set a real value`);
for (const key of ['POSTGRES_PASSWORD', 'APP_DB_PASSWORD', 'REDIS_PASSWORD']) if (!/^[a-f0-9]{64}$/i.test(process.env[key] ?? '')) failures.push(`${key}: use a generated 32-byte hexadecimal secret`);
if ((process.env.AUTH_SECRET?.length ?? 0) < 32) failures.push('AUTH_SECRET: at least 32 characters required');
if (Buffer.from(process.env.FIELD_ENCRYPTION_KEY ?? '', 'base64').length !== 32) failures.push('FIELD_ENCRYPTION_KEY: base64-encoded 32 bytes required');
const required = ['POSTGRES_PASSWORD', 'APP_DB_PASSWORD', 'REDIS_PASSWORD', 'AUTH_SECRET'];
const values = required.map(k => process.env[k]).filter(Boolean);
if (new Set(values).size !== values.length) failures.push('Use different secrets for database, Redis and authentication');
if (process.env.APP_HOST && !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/.test(process.env.APP_HOST)) failures.push('APP_HOST: use a hostname without scheme, path or port');
for (const key of ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'RESEND_API_KEY', 'ANTHROPIC_API_KEY']) if (!process.env[key]) warnings.push(`${key}: service unavailable until configured`);
for (const provider of ['GOOGLE', 'SLACK', 'QUICKBOOKS', 'XERO', 'CALENDLY']) {
  const count = ['CLIENT_ID', 'CLIENT_SECRET'].filter(s => process.env[`${provider}_${s}`]).length;
  if (count === 1) failures.push(`${provider}: configure both client ID and secret`);
  if (!count) warnings.push(`${provider}: OAuth credentials not configured`);
}
for (const message of failures) console.error(`BLOCKED ${message}`);
for (const message of warnings) console.log(`SETUP ${message}`);
console.log(failures.length ? `Configuration check failed (${failures.length} blockers).` : 'Core deployment configuration is valid. This does not verify provider accounts, DNS or deployment.');
process.exitCode = failures.length || (process.argv.includes('--strict') && warnings.length) ? 1 : 0;
