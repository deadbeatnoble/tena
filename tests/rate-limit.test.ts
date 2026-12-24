import { config } from "dotenv";
import { afterAll, describe, expect, it } from "vitest";
import { consumeRateLimit } from "../src/lib/rate-limit";
import { getSql } from "../src/lib/db";

config({ path: ".env.local" });

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("shared rate limiting", () => {
  it("blocks after the configured window is exceeded", async () => {
    const previousWindow = process.env.RATE_LIMIT_WINDOW_MAX;
    const previousDay = process.env.RATE_LIMIT_DAY_MAX;
    process.env.RATE_LIMIT_WINDOW_MAX = "2";
    process.env.RATE_LIMIT_DAY_MAX = "50";
    const stamp = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    try {
      const first = await consumeRateLimit(`test-ip-${stamp}`, `test-session-${stamp}`);
      const second = await consumeRateLimit(`test-ip-${stamp}`, `test-session-${stamp}`);
      const third = await consumeRateLimit(`test-ip-${stamp}`, `test-session-${stamp}`);
      expect(first.allowed).toBe(true);
      expect(second.allowed).toBe(true);
      expect(third.allowed).toBe(false);
    } finally {
      process.env.RATE_LIMIT_WINDOW_MAX = previousWindow;
      process.env.RATE_LIMIT_DAY_MAX = previousDay;
    }
  });

  afterAll(async () => {
    if (!hasDb) return;
    await getSql().end({ timeout: 1 });
  });
});
