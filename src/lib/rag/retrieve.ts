import { getConfig } from "../config";
import { getSql, toVectorLiteral } from "../db";
import { embedTexts } from "../providers";
import {
  distinctiveCoverage,
  distinctiveQueryTerms,
  extractHeadings,
  groundedOverlap,
  termAppearsInText,
  windowedTermCoverage,
} from "../safety/citations";
import { isGarbledText } from "./extract";
import { isReferralRefusedPathway } from "./structure";

export type RetrievedPassage = {
  id: string;
  sourceId: string;
  slug: string;
  title: string;
  issuer: string;
  year: number;
  license: string;
  sourceUrl: string;
  pageStart: number | null;
  pageEnd: number | null;
  section: string | null;
  content: string;
  score: number;
};

const SELECT_FIELDS = `
  c.id,
  c.source_id AS "sourceId",
  s.slug,
  s.title,
  s.issuer,
  s.year,
  s.license,
  s.source_url AS "sourceUrl",
  c.page_start AS "pageStart",
  c.page_end AS "pageEnd",
  c.section,
  c.content
`;

export async function retrievePassages(query: string): Promise<RetrievedPassage[]> {
  const config = getConfig();
  const searchText = buildSearchText(query);
  const [embedding] = await embedTexts([searchText]);
  const sql = getSql();
  const vector = toVectorLiteral(embedding);
  const candidateLimit = Math.max(config.retrievalTopK * 4, 16);
  const preferredSlug = preferredSourceSlug(query);
  const tsQuery = buildTsQuery(query);

  const vectorRows = preferredSlug
    ? await sql<(RetrievedPassage & { rank: number })[]>`
        SELECT
          ${sql.unsafe(SELECT_FIELDS)},
          1 - (c.embedding <=> ${vector}::vector) AS score
        FROM chunks c
        JOIN sources s ON s.id = c.source_id
        WHERE s.status = 'approved' AND c.embedding IS NOT NULL AND s.slug = ${preferredSlug}
        ORDER BY c.embedding <=> ${vector}::vector
        LIMIT ${candidateLimit}
      `
    : await sql<(RetrievedPassage & { rank: number })[]>`
        SELECT
          ${sql.unsafe(SELECT_FIELDS)},
          1 - (c.embedding <=> ${vector}::vector) AS score
        FROM chunks c
        JOIN sources s ON s.id = c.source_id
        WHERE s.status = 'approved' AND c.embedding IS NOT NULL
        ORDER BY c.embedding <=> ${vector}::vector
        LIMIT ${candidateLimit}
      `;

  const textRows = tsQuery
    ? preferredSlug
      ? await sql<(RetrievedPassage & { score: number })[]>`
          SELECT
            ${sql.unsafe(SELECT_FIELDS)},
            ts_rank_cd(c.tsv, to_tsquery('english', ${tsQuery})) AS score
          FROM chunks c
          JOIN sources s ON s.id = c.source_id
          WHERE s.status = 'approved'
            AND s.slug = ${preferredSlug}
            AND c.tsv @@ to_tsquery('english', ${tsQuery})
          ORDER BY score DESC
          LIMIT ${candidateLimit}
        `
      : await sql<(RetrievedPassage & { score: number })[]>`
          SELECT
            ${sql.unsafe(SELECT_FIELDS)},
            ts_rank_cd(c.tsv, to_tsquery('english', ${tsQuery})) AS score
          FROM chunks c
          JOIN sources s ON s.id = c.source_id
          WHERE s.status = 'approved'
            AND c.tsv @@ to_tsquery('english', ${tsQuery})
          ORDER BY score DESC
          LIMIT ${candidateLimit}
        `
    : [];

  const fused = fuseRanks(
    vectorRows.map((row) => ({ ...row, score: Number(row.score) })),
    textRows.map((row) => ({ ...row, score: Number(row.score) })),
  );

  const ranked = fused
    .map((passage) => {
      const lexical = groundedOverlap(query, [passage.content]);
      const coverage = distinctiveCoverage(query, [passage.content]);
      const rare = rareTermCoverage(query, passage.content);
      const window = windowedTermCoverage(distinctiveQueryTerms(query).join(" "), passage.content, 280);
      const headings = extractHeadings(passage.content).join(" ");
      const heading = headings ? distinctiveCoverage(query, [headings, passage.content.slice(0, 180)]) : 0;
      const feedingBoost =
        /\bfeed(ing)?\b/i.test(query) &&
        /\b(feeding recommendations|exclusively breastfeed the young infant)\b/i.test(passage.content)
          ? 0.7
          : /\bfeed(ing)?\b/i.test(query) &&
              /\b(feeding problem|feeding recommendations|exclusively breastfeed|breastfeed)\b/i.test(passage.content)
            ? 0.35
            : 0;
      const listBoost =
        /\bdanger signs?\b/i.test(query) && /IF ANY DANGER SIGN/i.test(passage.content)
          ? 0.4
          : /\bjaundice\b/i.test(query) && /CHECK FOR JAUNDICE|SEVERE JAUNDICE/i.test(passage.content)
            ? 0.4
            : 0;
      const returnBoost =
        /\breturn immediately\b/i.test(query) && /WHEN TO RETURN IMMEDIATELY|return immediately/i.test(passage.content)
          ? 0.55
          : 0;
      const assessmentBoost =
        /\bfast breathing\b/i.test(query) &&
        /SIGNS CLASSIFY IDENTIFY TREATMENT/i.test(passage.content) &&
        !isReferralRefusedPathway(passage.content)
          ? 0.3
          : 0;
      const garbledPenalty = isGarbledText(passage.content) ? 0.25 : 0;
      return {
        ...passage,
        coverage,
        rare,
        window,
        heading,
        score:
          Math.max(passage.score, lexical) +
          coverage * 0.55 +
          rare * 0.45 +
          window * 0.35 +
          heading * 0.4 +
          feedingBoost +
          listBoost +
          returnBoost +
          assessmentBoost -
          garbledPenalty,
      };
    })
    .sort(
      (a, b) =>
        b.rare - a.rare ||
        b.coverage - a.coverage ||
        b.heading - a.heading ||
        b.window - a.window ||
        b.score - a.score,
    );

  const focused = ranked.filter((passage) => passage.coverage >= 0.5 || passage.rare >= 1);
  const pool = focused.length ? focused : ranked;
  const top = pool
    .slice(0, config.retrievalTopK)
    .map(({ coverage, rare, window, heading, ...passage }) => passage);
  const expanded = await expandSamePageFromStore(top, config.retrievalTopK + 3);
  if (!/\bfeed(ing)?\b/i.test(query)) return expanded;
  if (/\bcomplementary feeding\b|\b6[-–]23 months\b/i.test(query)) return expanded;
  if (expanded.some((passage) => /feeding recommendations|exclusively breastfeed the young infant/i.test(passage.content))) {
    return expanded;
  }
  const extra = await sql<RetrievedPassage[]>`
    SELECT
      ${sql.unsafe(SELECT_FIELDS)},
      0::float AS score
    FROM chunks c
    JOIN sources s ON s.id = c.source_id
    WHERE s.status = 'approved'
      AND (
        c.content ILIKE '%Feeding recommendations%'
        OR c.content ILIKE '%EXCLUSIVELY BREASTFEED THE YOUNG INFANT%'
      )
    ORDER BY c.ordinal ASC
    LIMIT 4
  `;
  const seen = new Set(expanded.map((passage) => passage.id));
  for (const passage of extra) {
    if (seen.has(passage.id) || isGarbledText(passage.content)) continue;
    expanded.push({ ...passage, score: 0.4 });
    seen.add(passage.id);
  }
  return expanded;
}

function rareTermCoverage(query: string, content: string): number {
  const rare = distinctiveQueryTerms(query).filter((term) => term.length >= 7);
  if (rare.length === 0) return distinctiveCoverage(query, [content]);
  const hits = rare.filter((term) => termAppearsInText(term, content)).length;
  return hits / rare.length;
}

export async function retrievePassagesForGeneration(query: string): Promise<RetrievedPassage[]> {
  return retrievePassages(query);
}

function buildSearchText(query: string): string {
  const terms = distinctiveQueryTerms(query);
  return terms.length ? `${query} ${terms.join(" ")}` : query;
}

function buildTsQuery(query: string): string | null {
  const aliases: Record<string, string[]> = {
    advice: ["advise"],
    diarrhoea: ["diarrhea"],
    diarrhea: ["diarrhoea"],
    amoxicillin: ["amoxycillin"],
    giving: ["give"],
    give: ["giving"],
    given: ["give"],
    caregiver: ["caretaker"],
    checking: ["check"],
  };
  const terms = distinctiveQueryTerms(query)
    .flatMap((term) => [term, ...(aliases[term] ?? [])])
    .map((term) => term.replace(/[^a-z0-9]/g, ""))
    .filter((term) => term.length > 2);
  const unique = [...new Set(terms)];
  if (unique.length === 0) return null;
  return unique.map((term) => `${term}:*`).join(" | ");
}

function preferredSourceSlug(query: string): string | null {
  const value = query.toLowerCase();
  if (/\bmalaria\b/.test(value)) {
    return "who-malaria-guidelines-2026";
  }
  if (/\bcomplementary feeding\b|\b6[-–]23 months\b/.test(value)) {
    return "who-complementary-feeding-2023";
  }
  if (/\bpositive postnatal\b|\bpostnatal experience\b/.test(value)) {
    return "who-positive-postnatal-2022";
  }
  if (/\bmaternal health\b|\bantenatal\b|\bchildbirth\b|\bpregnan/.test(value)) {
    return "who-maternal-health-2025";
  }
  if (/\byoung[- ]infant\b|\bup to 2 months\b/.test(value)) {
    return "who-sick-young-infant-2019";
  }
  if (/\bcommunity\b|\bsick[- ]child\b|\b2 months up to 5\b/.test(value)) {
    return "who-sick-child-community-2020";
  }
  return null;
}

function fuseRanks(vectorRows: RetrievedPassage[], textRows: RetrievedPassage[]): RetrievedPassage[] {
  const scores = new Map<string, { passage: RetrievedPassage; score: number }>();
  const add = (rows: RetrievedPassage[]) => {
    rows.forEach((passage, index) => {
      const current = scores.get(passage.id);
      const rrf = 1 / (60 + index + 1);
      if (current) {
        current.score += rrf;
        current.passage.score = Math.max(current.passage.score, passage.score);
      } else {
        scores.set(passage.id, { passage: { ...passage }, score: rrf });
      }
    });
  };
  add(vectorRows);
  add(textRows);
  return [...scores.values()]
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.passage);
}

async function expandSamePageFromStore(
  top: RetrievedPassage[],
  limit: number,
): Promise<RetrievedPassage[]> {
  const selected = [...top];
  const seen = new Set(selected.map((passage) => passage.id));
  const pages = top
    .filter((passage) => passage.pageStart)
    .map((passage) => ({ slug: passage.slug, page: passage.pageStart as number }));
  if (pages.length === 0) return selected;

  const sql = getSql();
  for (const page of pages) {
    if (selected.length >= limit) break;
    const siblings = await sql<RetrievedPassage[]>`
      SELECT
        ${sql.unsafe(SELECT_FIELDS)},
        0::float AS score
      FROM chunks c
      JOIN sources s ON s.id = c.source_id
      WHERE s.status = 'approved'
        AND s.slug = ${page.slug}
        AND c.page_start = ${page.page}
      ORDER BY c.ordinal ASC
    `;
    for (const sibling of siblings) {
      if (selected.length >= limit) break;
      if (seen.has(sibling.id) || isGarbledText(sibling.content)) continue;
      selected.push({ ...sibling, score: 0 });
      seen.add(sibling.id);
    }
  }
  return selected;
}

export function strongestScore(passages: RetrievedPassage[]): number {
  return passages.reduce((best, passage) => Math.max(best, passage.score), 0);
}

export function passageSupportsQuery(query: string, passage: RetrievedPassage): boolean {
  return distinctiveQueryTerms(query).some((term) => termAppearsInText(term, passage.content));
}
