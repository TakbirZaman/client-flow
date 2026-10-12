import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
const template = await readFile(new URL('../.env.production.example', import.meta.url), 'utf8');
const secrets = ['POSTGRES_PASSWORD', 'APP_DB_PASSWORD', 'REDIS_PASSWORD', 'AUTH_SECRET', 'FIELD_ENCRYPTION_KEY'];
const result = template.replace(/^(\w+)=$/gm, (line, key) => secrets.includes(key) ? `${key}=${randomBytes(32).toString(key === 'FIELD_ENCRYPTION_KEY' ? 'base64' : 'hex')}` : line);
try {
  await writeFile(new URL('../.env.production', import.meta.url), result, { flag: 'wx', mode: 0o600 });
  console.log('Created .env.production. Set APP_HOST, ACME_EMAIL, EMAIL_FROM and provider credentials before deployment. Existing files are never overwritten.');
} catch (error) {
  if (error.code === 'EEXIST') { console.error('.env.production already exists; kept unchanged.'); process.exitCode = 1; }
  else throw error;
}
