import { config } from "dotenv";
import { afterAll, describe, expect, it } from "vitest";
import { GET } from "../src/app/api/health/route";
import { getSql } from "../src/lib/db";

config({ path: ".env.local" });

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("health endpoint", () => {
  it("reports database and provider configuration", async () => {
    const response = await GET();
    const body = (await response.json()) as {
      status: string;
      database: string;
      llmConfigured: boolean;
    };
    expect(body.database).toBe("up");
    expect(body.llmConfigured).toBe(true);
    expect(response.status).toBe(200);
    expect(body.status).toBe("ok");
  });

  afterAll(async () => {
    if (!hasDb) return;
    await getSql().end({ timeout: 1 });
  });
});
