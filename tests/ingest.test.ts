import { config } from "dotenv";
import { afterAll, describe, expect, it } from "vitest";
import { getSql } from "../src/lib/db";

config({ path: ".env.local" });

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("ingest duplicates", () => {
  it("keeps unique chunk hashes per source", async () => {
    const sql = getSql();
    const rows = await sql<{ slug: string; chunks: string; unique_hashes: string }[]>`
      SELECT s.slug,
             count(*)::text AS chunks,
             count(DISTINCT c.content_hash)::text AS unique_hashes
      FROM sources s
      JOIN chunks c ON c.source_id = s.id
      WHERE s.status = 'approved'
      GROUP BY s.slug
    `;
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(Number(row.chunks)).toBe(Number(row.unique_hashes));
      expect(Number(row.chunks)).toBeGreaterThan(0);
    }
  });

  afterAll(async () => {
    if (!hasDb) return;
    await getSql().end({ timeout: 1 });
  });
});
