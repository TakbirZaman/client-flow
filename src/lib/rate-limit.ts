// src/lib/rate-limit.ts
import { randomUUID } from "node:crypto";
import { redis } from "@/lib/redis";
import { logger } from "@/lib/logger";

export interface RateLimitResult {
  ok: boolean;
  remaining: number;
  retryAfterSec: number;
}

/** Redis sliding-window limiter (sorted set of request timestamps). */
export async function rateLimit(
  key: string,
  limit: number,
  windowSec: number,
): Promise<RateLimitResult> {
  const now = Date.now();
  const windowMs = windowSec * 1000;
  const redisKey = `rl:${key}`;
  try {
    const res = await redis
      .multi()
      .zremrangebyscore(redisKey, 0, now - windowMs)
      .zadd(redisKey, now, `${now}-${randomUUID()}`)
      .zcard(redisKey)
      .pexpire(redisKey, windowMs)
      .exec();
    const count = Number(res?.[2]?.[1] ?? 0);
    return {
      ok: count <= limit,
      remaining: Math.max(0, limit - count),
      retryAfterSec: windowSec,
    };
  } catch (error) {
    // Fail closed: authentication and public tokens must not lose brute-force protection.
    logger.error({ err: error, key }, "rate limiter unavailable");
    return { ok: false, remaining: 0, retryAfterSec: windowSec };
  }
}
