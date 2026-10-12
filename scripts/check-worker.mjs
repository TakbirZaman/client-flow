import Redis from 'ioredis';
const connection = new Redis(process.env.REDIS_URL, { maxRetriesPerRequest: 1, connectTimeout: 2000, commandTimeout: 2000, retryStrategy: () => null });
connection.on('error', () => {});
try {
  const value = await connection.get('clientflow:worker:heartbeat');
  process.exitCode = value && Date.now() - Number(value) < 45000 ? 0 : 1;
} catch { process.exitCode = 1; }
finally { connection.disconnect(); }
