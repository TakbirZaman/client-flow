// src/lib/api.ts
import { resolveMobileSession } from "@/features/mobile/service";
import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { ZodError } from "zod";
import { AppError, unauthorized, validation } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { resolveApiKey } from "@/features/api-keys/service";
import type { WorkspaceContext } from "@/types";

type RouteParams = Record<string, string>;
type Handler<P extends RouteParams> = (
  req: NextRequest,
  ctx: WorkspaceContext,
  params: P,
) => Promise<NextResponse>;

function errorBody(
  code: string,
  message: string,
  details?: unknown,
): { error: { code: string; message: string; details?: unknown } } {
  return {
    error: { code, message, ...(details === undefined ? {} : { details }) },
  };
}

function toErrorResponse(error: unknown, requestId: string): NextResponse {
  if (error instanceof ZodError) {
    return NextResponse.json(
      errorBody("VALIDATION_ERROR", "Invalid input", error.flatten()),
      { status: 400 },
    );
  }
  if (error instanceof AppError) {
    return NextResponse.json(
      errorBody(error.code, error.message, error.details),
      { status: error.status },
    );
  }
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  ) {
    return NextResponse.json(errorBody("CONFLICT", "Resource already exists"), {
      status: 409,
    });
  }
  // Never leak raw error messages in responses.
  logger.error({ err: error, requestId }, "unhandled API error");
  return NextResponse.json(errorBody("INTERNAL", "Internal server error"), {
    status: 500,
  });
}

export async function readJson(req: NextRequest): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw validation({ body: ["Request body must be valid JSON"] });
  }
}

/**
 * Public API middleware: IP rate limit -> Bearer API key auth -> per-key rate limit -> handler.
 * Auth lives here (one place), never inside individual handlers.
 */
export function apiRoute<P extends RouteParams = RouteParams>(
  handler: Handler<P>,
) {
  return async (
    req: NextRequest,
    { params }: { params: Promise<P> },
  ): Promise<NextResponse> => {
    const requestId = randomUUID();
    try {
      const ip =
        req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
      const ipLimit = await rateLimit(`api-ip:${ip}`, 300, 60);
      if (!ipLimit.ok) {
        return NextResponse.json(
          errorBody("RATE_LIMITED", "Too many requests"),
          {
            status: 429,
            headers: { "Retry-After": String(ipLimit.retryAfterSec) },
          },
        );
      }

      const bearer = req.headers
        .get("authorization")
        ?.match(/^Bearer\s+(.+)$/i)?.[1];
      if (!bearer) throw unauthorized("Missing API key");
      const ctx = bearer.startsWith("cf_mobile_")
        ? await resolveMobileSession(bearer.trim())
        : await resolveApiKey(bearer.trim());
      if (!ctx) throw unauthorized("Invalid API key");

      const keyLimit = await rateLimit(`api-key:${ctx.userId}`, 120, 60);
      if (!keyLimit.ok) {
        return NextResponse.json(
          errorBody("RATE_LIMITED", "Rate limit exceeded"),
          {
            status: 429,
            headers: { "Retry-After": String(keyLimit.retryAfterSec) },
          },
        );
      }

      const res = await handler(req, ctx, await params);
      res.headers.set("X-Request-Id", requestId);
      return res;
    } catch (error) {
      const res = toErrorResponse(error, requestId);
      res.headers.set("X-Request-Id", requestId);
      return res;
    }
  };
}
