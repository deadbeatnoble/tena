import { config } from "dotenv";
import { afterAll, describe, expect, it } from "vitest";
import { retrievePassages, strongestScore } from "../src/lib/rag/retrieve";
import { distinctiveCoverage, groundedOverlap } from "../src/lib/safety/citations";
import { getSql } from "../src/lib/db";

config({ path: ".env.local" });

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("retrieval", () => {
  it("returns the expected source for an educational guideline question", async () => {
    const passages = await retrievePassages(
      "What danger signs does the community sick-child chart booklet list?",
    );
    expect(passages.length).toBeGreaterThan(0);
    expect(passages.some((passage) => passage.slug === "who-sick-child-community-2020")).toBe(true);
    expect(strongestScore(passages)).toBeGreaterThan(0.22);
  });

  it("retrieves community diarrhoea home-care passages", async () => {
    const passages = await retrievePassages("Which section describes home-care advice for diarrhoea?");
    expect(passages.some((passage) => /diarrhoea/i.test(passage.content) && /ORS/i.test(passage.content))).toBe(
      true,
    );
    expect(
      distinctiveCoverage(
        "Which section describes home-care advice for diarrhoea?",
        passages.map((passage) => passage.content),
      ),
    ).toBeGreaterThanOrEqual(0.5);
  });

  it("does not treat an unrelated cooking question as strong guideline evidence", async () => {
    const question = "How do I bake a chocolate cake with frosting?";
    const passages = await retrievePassages(question);
    const lexical = groundedOverlap(
      question,
      passages.map((passage) => passage.content),
    );
    expect(lexical).toBeLessThan(0.12);
  });

  afterAll(async () => {
    if (!hasDb) return;
    await getSql().end({ timeout: 1 });
  });
});
