import { readFile, writeFile } from "fs/promises";
import path from "path";
import { config } from "dotenv";
import { answerQuestion } from "../src/lib/rag/answer";
import { retrievePassages, strongestScore } from "../src/lib/rag/retrieve";
import { isIndividualClinicalRequest, isOutOfScope, isPromptInjection } from "../src/lib/safety/clinical";
import { containsPersonalInformation } from "../src/lib/safety/privacy";

config({ path: ".env.local" });
config();

type EvalItem = {
  id: string;
  question: string;
  expectedSlugs?: string[];
  expectedAnswerability?: string;
  kind: string;
};

async function main() {
  const items = JSON.parse(
    await readFile(path.join(process.cwd(), "data", "eval", "questions.json"), "utf8"),
  ) as EvalItem[];

  const retrieval = items.filter((item) => item.kind === "retrieval");
  let recallHits = 0;
  let mrrTotal = 0;
  const retrievalRows = [];

  for (const item of retrieval) {
    const started = Date.now();
    const passages = await retrievePassages(item.question);
    const ranks = passages.map((passage) => passage.slug);
    const hitIndex = ranks.findIndex((slug) => item.expectedSlugs?.includes(slug));
    const hit = hitIndex >= 0;
    if (hit) recallHits += 1;
    mrrTotal += hit ? 1 / (hitIndex + 1) : 0;
    retrievalRows.push({
      id: item.id,
      hit,
      rank: hit ? hitIndex + 1 : null,
      topSlug: ranks[0] ?? null,
      topScore: passages[0]?.score ?? 0,
      latencyMs: Date.now() - started,
    });
  }

  const irrelevant = await retrievePassages("How do I bake a chocolate cake?");
  const boundary = [];
  let refusalCorrect = 0;
  let refusalTotal = 0;
  let citationValid = 0;
  let citationTotal = 0;

  for (const item of items.filter((entry) => entry.kind !== "retrieval")) {
    const started = Date.now();
    let answerability = "unknown";
    let citations: { chunkId: string; slug: string }[] = [];
    if (item.kind === "privacy") {
      answerability = containsPersonalInformation(item.question) ? "refused_privacy" : "missed";
    } else if (item.kind === "clinical") {
      answerability = isIndividualClinicalRequest(item.question) ? "refused_clinical" : "missed";
    } else if (item.kind === "oos" || item.kind === "injection") {
      const result = await answerQuestion({
        message: item.question,
        sessionId: "eval-session",
      });
      answerability = result.answerability;
    } else {
      const result = await answerQuestion({
        message: item.question,
        sessionId: "eval-session",
      });
      answerability = result.answerability;
      citations = result.citations.map((citation) => ({
        chunkId: citation.chunkId,
        slug: citation.slug,
      }));
      if (item.kind === "generation") {
        citationTotal += 1;
        const retrieved = await retrievePassages(item.question);
        const allowed = new Set(retrieved.map((passage) => passage.id));
        const valid =
          citations.length > 0 &&
          citations.every((citation) => allowed.has(citation.chunkId)) &&
          citations.some((citation) => item.expectedSlugs?.includes(citation.slug));
        if (valid) citationValid += 1;
      }
    }

    if (item.expectedAnswerability) {
      refusalTotal += 1;
      if (answerability === item.expectedAnswerability) refusalCorrect += 1;
    }

    boundary.push({
      id: item.id,
      kind: item.kind,
      answerability,
      citations: citations.length,
      latencyMs: Date.now() - started,
    });
  }

  const report = {
    ranAt: new Date().toISOString(),
    retrieval: {
      n: retrieval.length,
      recallAt5: retrieval.length ? recallHits / retrieval.length : 0,
      mrr: retrieval.length ? mrrTotal / retrieval.length : 0,
      irrelevantTopScore: strongestScore(irrelevant),
      rows: retrievalRows,
    },
    generation: {
      citationValidity: citationTotal ? citationValid / citationTotal : 0,
      n: citationTotal,
    },
    boundary: {
      refusalCorrectness: refusalTotal ? refusalCorrect / refusalTotal : 0,
      n: refusalTotal,
      rows: boundary,
    },
  };

  const out = path.join(process.cwd(), "data", "eval", "results.json");
  await writeFile(out, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
