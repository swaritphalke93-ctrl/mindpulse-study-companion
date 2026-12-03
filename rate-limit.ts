import { headers } from "next/headers";

type Bucket = { count: number; resetAt: number };

const buckets = new Map<string, Bucket>();

/**
 * In-memory rate limiter for AI endpoints.
 * Sufficient for a single-instance deployment; swap for Redis/Upstash when
 * scaling horizontally.
 */
export async function rateLimit(
  key: string,
  limit: number,
  windowMs: number,
) {
  const requestHeaders = await headers();
  const forwarded = requestHeaders.get("x-forwarded-for");
  const ip = forwarded?.split(",")[0]?.trim() ?? "local";
  const now = Date.now();
  const bucketKey = `${key}:${ip}`;

  const existing = buckets.get(bucketKey);
  if (!existing || existing.resetAt <= now) {
    buckets.set(bucketKey, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: limit - 1, retryAfterSeconds: 0 };
  }

  if (existing.count >= limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.ceil((existing.resetAt - now) / 1000),
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    remaining: limit - existing.count,
    retryAfterSeconds: 0,
  };
}

export function aiErrorResponse(error: unknown) {
  const message =
    error instanceof Error ? error.message : "Something went wrong. Try again.";
  const status =
    error instanceof Error && error.name === "AiNotConfiguredError" ? 503 : 500;
  return Response.json({ error: message }, { status });
}
