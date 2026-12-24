import { getConfig } from "./config";
import { getSql } from "./db";
import { hashIdentifier } from "./session";

export type RateLimitResult = {
  allowed: boolean;
  retryAfterSeconds: number;
  scope: "window" | "day" | null;
};

export async function consumeRateLimit(ip: string, sessionId: string): Promise<RateLimitResult> {
  const config = getConfig();
  const sql = getSql();
  const ipHash = hashIdentifier(ip || "unknown");
  const sessionHash = hashIdentifier(sessionId);
  const checks: Array<{ key: string; windowMs: number; max: number; scope: "window" | "day" }> = [
    {
      key: `ip:${ipHash}:10m`,
      windowMs: config.rateLimitWindowMs,
      max: config.rateLimitWindowMax,
      scope: "window",
    },
    {
      key: `ip:${ipHash}:1d`,
      windowMs: 24 * 60 * 60 * 1000,
      max: config.rateLimitDayMax,
      scope: "day",
    },
    {
      key: `session:${sessionHash}:10m`,
      windowMs: config.rateLimitWindowMs,
      max: config.rateLimitWindowMax,
      scope: "window",
    },
  ];

  for (const check of checks) {
    const windowStart = new Date(Math.floor(Date.now() / check.windowMs) * check.windowMs);
    const [row] = await sql<{ count: number }[]>`
      INSERT INTO rate_limits (key_hash, window_start, count)
      VALUES (${check.key}, ${windowStart}, 1)
      ON CONFLICT (key_hash, window_start)
      DO UPDATE SET count = rate_limits.count + 1
      RETURNING count
    `;
    if (row.count > check.max) {
      const retryAfterSeconds = Math.ceil(
        (windowStart.getTime() + check.windowMs - Date.now()) / 1000,
      );
      return { allowed: false, retryAfterSeconds: Math.max(retryAfterSeconds, 1), scope: check.scope };
    }
  }

  return { allowed: true, retryAfterSeconds: 0, scope: null };
}
