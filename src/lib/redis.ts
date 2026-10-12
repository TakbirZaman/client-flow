// src/lib/redis.ts
import Redis from "ioredis";

const globalForRedis = globalThis as unknown as { redis?: Redis };

export function createRedis(lazy = false): Redis {
  // maxRetriesPerRequest: null is required by BullMQ workers.
  return new Redis(process.env.REDIS_URL ?? "redis://localhost:6379", {
    maxRetriesPerRequest: null,
    lazyConnect: lazy,
  });
}

export const redis: Redis =
  globalForRedis.redis ??
  new Redis(process.env.REDIS_URL ?? "redis://localhost:6379", {
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    connectTimeout: 2000,
    commandTimeout: 3000,
  });
if (process.env.NODE_ENV !== "production") globalForRedis.redis = redis;
