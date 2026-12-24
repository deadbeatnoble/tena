import { DISCLAIMER, getConfig } from "../config";
import { getSql } from "../db";
import { generateAnswer, ProviderError } from "../providers";
import {
  distinctiveCoverage,
  extractHeadings,
  groundedOverlap,
  isFollowUpQuestion,
  isSectionQuestion,
  omittedQueryRows,
  parseCitationIds,
  retainSupportedSentences,
  sentenceSupported,
  splitAnswerAndCitations,
  supportingExcerpt,
  windowedTermCoverage,
  distinctiveQueryTerms,
  excerptSupportsAnswer,
} from "../safety/citations";
import { isIndividualClinicalRequest, isOutOfScope, isPromptInjection } from "../safety/clinical";
import { containsPersonalInformation } from "../safety/privacy";
import { isGarbledText } from "./extract";
import {
  followUpKind,
  isTransformedAnswer,
  rewriteAddsNewClaims,
  rewriteLooksTransformed,
  rewritePreservesSubject,
  rewritePriorAnswer,
} from "./followup";
import { buildAnswerPrompt, buildFollowUpPrompt } from "./prompt";
import { retrievePassages, strongestScore, type RetrievedPassage } from "./retrieve";
import {
  extractAgeBandRows,
  extractCheckboxItems,
  extractDangerSignItems,
  extractListedSigns,
  extractReturnImmediatelySigns,
  extractFeedingLines,
  extractConditionBlock,
  extractHomeCareLines,
  extractZincLines,
  isDefinitionQuestion,
  isFeedingQuestion,
  isHomeCareQuestion,
  isAssessmentPrompt,
  isListQuestion,
  isZincQuestion,
  missingItems,
  preferAssessmentPassages,
} from "./structure";

export type Answerability =
  | "supported"
  | "partial"
  | "insufficient"
  | "out_of_scope"
  | "refused_clinical"
  | "refused_privacy";

export type Citation = {
  chunkId: string;
  title: string;
  issuer: string;
  year: number;
  page: string;
  excerpt: string;
  sourceUrl: string;
  license: string;
  slug: string;
};

export type ChatResult = {
  conversationId: string;
  answer: string;
  answerability: Answerability;
  citations: Citation[];
  disclaimer: string;
};

function pageLabel(passage: RetrievedPassage): string {
  if (passage.pageStart && passage.pageEnd && passage.pageStart !== passage.pageEnd) {
    return `${passage.pageStart}–${passage.pageEnd}`;
  }
  return passage.pageStart ? String(passage.pageStart) : passage.section ?? "section";
}

function toCitation(passage: RetrievedPassage, answer: string, query = ""): Citation {
  return {
    chunkId: passage.id,
    title: passage.title,
    issuer: passage.issuer,
    year: passage.year,
    page: pageLabel(passage),
    excerpt: isSectionQuestion(query)
      ? `${extractHeadings(passage.content).slice(0, 2).join(" ")} ${extractConditionBlock(passage.content, query) ?? supportingExcerpt(answer, passage.content, 420, query)}`.trim()
      : supportingExcerpt(answer, passage.content, isListQuestion(query) ? 980 : 720, query),
    sourceUrl: passage.sourceUrl,
    license: passage.license,
    slug: passage.slug,
  };
}

function overlapLength(left: string, right: string): number {
  const max = Math.min(left.length, right.length, 240);
  for (let size = max; size >= 24; size -= 1) {
    if (left.endsWith(right.slice(0, size))) return size;
  }
  return 0;
}

function stitchChunks(chunks: string[]): string {
  const unused = [...new Set(chunks.filter(Boolean))];
  if (unused.length === 0) return "";
  unused.sort((a, b) => b.length - a.length);
  let merged = unused.shift() ?? "";
  while (unused.length) {
    let bestIndex = 0;
    let bestScore = -1;
    let bestText = merged;
    unused.forEach((chunk, index) => {
      if (merged.includes(chunk)) {
        if (chunk.length > bestScore) {
          bestIndex = index;
          bestScore = chunk.length;
          bestText = merged;
        }
        return;
      }
      if (chunk.includes(merged)) {
        if (merged.length > bestScore) {
          bestIndex = index;
          bestScore = merged.length;
          bestText = chunk;
        }
        return;
      }
      const append = overlapLength(merged, chunk);
      const prepend = overlapLength(chunk, merged);
      if (append > bestScore) {
        bestIndex = index;
        bestScore = append;
        bestText = `${merged}${chunk.slice(append)}`;
      }
      if (prepend > bestScore) {
        bestIndex = index;
        bestScore = prepend;
        bestText = `${chunk}${merged.slice(prepend)}`;
      }
    });
    const chosen = unused.splice(bestIndex, 1)[0];
    merged = bestScore >= 24 ? bestText : `${merged} ${chosen}`;
  }
  return merged.replace(/\s+/g, " ").trim();
}

function mergeSamePage(passages: RetrievedPassage[]): RetrievedPassage[] {
  const groups = new Map<string, RetrievedPassage[]>();
  for (const passage of passages) {
    const key = `${passage.slug}:${passage.pageStart ?? passage.id}`;
    const list = groups.get(key) ?? [];
    list.push(passage);
    groups.set(key, list);
  }
  return [...groups.values()].map((group) => {
    const primary = group[0];
    return {
      ...primary,
      content: stitchChunks(group.map((passage) => passage.content)),
      score: Math.max(...group.map((passage) => passage.score)),
    };
  });
}

function extractiveAnswer(query: string, passages: RetrievedPassage[]): {
  answer: string;
  citations: RetrievedPassage[];
} | null {
  const ranked = passages
    .map((passage) => ({
      passage,
      coverage: distinctiveCoverage(query, [passage.content]),
      excerpt: supportingExcerpt(query, passage.content, 520, query),
    }))
    .filter(
      (entry) =>
        entry.coverage >= 0.75 &&
        distinctiveCoverage(query, [entry.excerpt]) >= 0.67 &&
        entry.excerpt.length >= 80,
    )
    .sort((a, b) => b.coverage - a.coverage);
  const best = ranked[0];
  if (!best) return null;
  return {
    answer: `The guideline passage on page ${pageLabel(best.passage)} says: ${best.excerpt}`,
    citations: ranked.slice(0, 2).map((entry) => entry.passage),
  };
}

function sectionAnswer(query: string, passages: RetrievedPassage[]): {
  answer: string;
  citations: RetrievedPassage[];
} | null {
  const ranked = passages
    .map((passage) => {
      const headings = extractHeadings(passage.content).filter(
        (heading) =>
          distinctiveCoverage(query, [heading, passage.content]) >= 0.5 &&
          (distinctiveCoverage(query, [heading]) >= 0.25 || distinctiveCoverage(query, [passage.content]) >= 0.75),
      );
      return { passage, headings, coverage: distinctiveCoverage(query, [passage.content]) };
    })
    .filter((entry) => entry.headings.length > 0 && entry.coverage >= 0.75)
    .sort((a, b) => b.coverage - a.coverage);
  if (!ranked.length) return null;
  const lines = ranked.slice(0, 2).map((entry) => {
    const headings = [...entry.headings]
      .sort((a, b) => distinctiveCoverage(query, [b]) - distinctiveCoverage(query, [a]))
      .slice(0, 2);
    return `Page ${pageLabel(entry.passage)}: ${headings.join("; ")}`;
  });
  return {
    answer: `The retrieved chart sections for this question are ${lines.join(". ")}.`,
    citations: ranked.slice(0, 2).map((entry) => entry.passage),
  };
}

function completeOmittedRows(answer: string, query: string, passages: RetrievedPassage[]): string {
  const additions = passages.flatMap((passage) => omittedQueryRows(answer, query, passage.content));
  const unique = [...new Set(additions)].filter((row) => !answer.toLowerCase().includes(row.toLowerCase().slice(0, 40)));
  if (!unique.length) return answer;
  return `${answer}\n${unique.join("\n")}`.trim();
}

function structuredAnswer(
  query: string,
  passages: RetrievedPassage[],
): { answer: string; citations: RetrievedPassage[]; complete: boolean } | null {
  if (/\breturn immediately\b/i.test(query)) {
    const ranked = passages
      .map((passage) => ({ passage, items: extractReturnImmediatelySigns(passage.content) }))
      .filter((entry) => entry.items.length >= 3)
      .sort((a, b) => b.items.length - a.items.length);
    const best = ranked[0];
    if (best) {
      return {
        answer: [
          "The chart says to return immediately if the young infant has any of these signs:",
          ...best.items.map((item) => `- ${item}`),
        ].join("\n"),
        citations: [best.passage],
        complete: true,
      };
    }
  }

  if (isListQuestion(query)) {
    const ranked = passages
      .map((passage) => ({
        passage,
        items: /\bdanger signs?\b/i.test(query)
          ? extractDangerSignItems(passage.content)
          : extractListedSigns(passage.content, query),
      }))
      .filter((entry) => entry.items.length >= 2)
      .sort((a, b) => b.items.length - a.items.length);
    const best = ranked[0];
    if (!best) return null;
    const items = best.items.filter((item) => !isAssessmentPrompt(item) && !/\?$/.test(item));
    if (items.length < 2) return null;
    const qualifier = /6 months up to 5 years/i.test(best.passage.content)
      ? "For a child age 6 months up to 5 years, the chart also lists MUAC strap colours and swelling of both feet."
      : "";
    const extractedAll =
      /\bdanger signs?\b/i.test(query)
        ? extractDangerSignItems(best.passage.content)
        : extractListedSigns(best.passage.content, query);
    return {
      answer: [
        /\bdanger signs?\b/i.test(query) ? "The chart lists these danger signs:" : "The chart lists these signs:",
        ...items.map((item) => `- ${item}`),
        qualifier,
      ]
        .filter(Boolean)
        .join("\n"),
      citations: [best.passage],
      complete:
        extractedAll.length >= 2 &&
        missingItems(items.join(" "), extractedAll).length === 0 &&
        !extractedAll.some((item) => isAssessmentPrompt(item)),
    };
  }

  if (isDefinitionQuestion(query) || /\bfast breathing\b/i.test(query)) {
    const candidatePassages = preferAssessmentPassages(query, passages);
    const assessmentPassages = candidatePassages.filter((passage) =>
      /SIGNS CLASSIFY IDENTIFY TREATMENT/i.test(passage.content),
    );
    const rowPassages = assessmentPassages.length ? assessmentPassages : candidatePassages;
    const rows = rowPassages.flatMap((passage) =>
      extractAgeBandRows(passage.content, query).map((row) => ({ ...row, passage })),
    );
    const uniqueRows = rows.filter(
      (row, index) => rows.findIndex((other) => other.text.toLowerCase() === row.text.toLowerCase()) === index,
    );
    if (uniqueRows.length >= 2) {
      const citations = [...new Map(uniqueRows.map((row) => [row.passage.id, row.passage])).values()];
      return {
        answer: [
          "The chart describes this finding in more than one age band:",
          ...uniqueRows.map((row) => `- ${row.text}`),
        ].join("\n"),
        citations,
        complete: true,
      };
    }
  }

  if (isFeedingQuestion(query) || /\bbreastfeed/i.test(query)) {
    const ranked = passages
      .map((passage) => ({ passage, lines: extractFeedingLines(passage.content) }))
      .filter((entry) => entry.lines.length >= 2)
      .sort((a, b) => {
        const rank = (text: string) =>
          Number(/feeding recommendations|exclusively breastfeed/i.test(text)) * 2 +
          Number(/feeding problem/i.test(text));
        return rank(b.passage.content) - rank(a.passage.content) || b.lines.length - a.lines.length;
      })
      .slice(0, 2);
    if (ranked.length) {
      return {
        answer: [
          "The chart gives this feeding advice:",
          ...ranked.flatMap((entry) => entry.lines.slice(0, 4).map((line) => `- ${line.replace(/^[-+➜•−]\s*/, "")}`)),
        ].join("\n"),
        citations: ranked.map((entry) => entry.passage),
        complete: ranked.some((entry) =>
          /feeding recommendations|exclusively breastfeed|feeding problem/i.test(entry.passage.content),
        ),
      };
    }
  }

  if (isZincQuestion(query)) {
    const ranked = passages
      .map((passage) => ({ passage, lines: extractZincLines(passage.content) }))
      .filter((entry) => entry.lines.length >= 1)
      .sort((a, b) => b.lines.join(" ").length - a.lines.join(" ").length);
    const best = ranked[0];
    if (best) {
      return {
        answer: ["The chart gives this zinc advice:", ...best.lines.map((line) => `- ${line.replace(/^[-+➜•\s]+/, "")}`)].join(
          "\n",
        ),
        citations: [best.passage],
        complete: /10 days/i.test(best.lines.join(" ")) && /1\/2 tablet|half tablet/i.test(best.lines.join(" ")),
      };
    }
  }

  if (isHomeCareQuestion(query)) {
    const scoped = passages.filter(
      (passage) =>
        extractConditionBlock(passage.content, query) &&
        !(/GIVE FIRST DOSE|REFER CHILD URGENTLY/i.test(passage.content) && !/TREAT AT HOME/i.test(passage.content)),
    );
    const sourcePassages = scoped.length ? scoped : passages;
    const lines = sourcePassages.flatMap((passage) =>
      extractHomeCareLines(passage.content, query).map((line) => ({ line, passage })),
    );
    const unique = lines.filter(
      (entry, index) => lines.findIndex((other) => other.line.toLowerCase() === entry.line.toLowerCase()) === index,
    );
    if (unique.length >= 2) {
      const citations = [...new Map(unique.map((entry) => [entry.passage.id, entry.passage])).values()].slice(0, 3);
      const hasOrs = unique.some((entry) => /\bors\b/i.test(entry.line));
      return {
        answer: [
          "The chart gives this home-care advice:",
          ...unique.slice(0, 8).map((entry) => `- ${entry.line.replace(/^[-+➜•\s]+/, "")}`),
        ].join("\n"),
        citations,
        complete: !/\b(diarrhoea|diarrhea)\b/i.test(query) || hasOrs,
      };
    }
  }

  return null;
}

function incompleteLimitation(answer: string): string {
  if (/may be incomplete|do not establish a complete/i.test(answer)) return answer;
  return `${answer}\nThe retrieved excerpts do not establish a complete list, so this answer may be incomplete.`.trim();
}

function claimsMatchCitations(answer: string, citations: Citation[]): boolean {
  if (!citations.length) return false;
  return excerptSupportsAnswer(
    answer,
    citations.map((citation) => citation.excerpt),
  );
}

type HistoryTurn = {
  id: string;
  role: string;
  content: string;
};

function previousUserQuestion(history: HistoryTurn[]): string | null {
  for (let index = history.length - 1; index >= 0; index -= 1) {
    const turn = history[index];
    if (turn.role !== "user") continue;
    if (!isFollowUpQuestion(turn.content)) return turn.content;
  }
  return null;
}

function previousContentAnswer(history: HistoryTurn[]): HistoryTurn | null {
  for (let index = history.length - 1; index >= 0; index -= 1) {
    const turn = history[index];
    if (turn.role !== "assistant") continue;
    if (!isTransformedAnswer(turn.content)) return turn;
  }
  for (let index = history.length - 1; index >= 0; index -= 1) {
    const turn = history[index];
    if (turn.role === "assistant") return turn;
  }
  return null;
}

function selectSupportingCitations(
  answer: string,
  query: string,
  passages: RetrievedPassage[],
  citedIds: string[],
): RetrievedPassage[] {
  const ranked = passages
    .filter((passage) => !isGarbledText(passage.content))
    .map((passage) => {
      const excerptText = supportingExcerpt(answer, passage.content);
      return {
        passage,
        cited: citedIds.includes(passage.id),
        excerptText,
        answerOverlap: groundedOverlap(answer, [excerptText, passage.content]),
        queryCoverage: distinctiveCoverage(query, [passage.content]),
      };
    })
    .filter((entry) => entry.answerOverlap >= 0.16 && entry.queryCoverage >= 0.67)
    .sort((a, b) => {
      const citedBoost = Number(b.cited) - Number(a.cited);
      if (citedBoost !== 0 && Math.abs(b.answerOverlap - a.answerOverlap) < 0.05) return citedBoost;
      return b.answerOverlap + b.queryCoverage - (a.answerOverlap + a.queryCoverage);
    });

  const sentences = answer
    .split(/\n+/)
    .flatMap((block) => block.split(/(?<=[.!?])\s+/))
    .map((part) => part.trim())
    .filter(Boolean);
  const byPage = new Map<string, (typeof ranked)[number] & { covers: number }>();
  for (const entry of ranked) {
    const pageKey = `${entry.passage.slug}:${entry.passage.pageStart ?? entry.passage.id}`;
    const covers = sentences.filter((sentence) => sentenceSupported(sentence, [entry.passage.content])).length;
    const current = byPage.get(pageKey);
    if (!current || covers > current.covers || (covers === current.covers && entry.answerOverlap > current.answerOverlap)) {
      byPage.set(pageKey, { ...entry, covers });
    }
  }
  const remaining = new Set(sentences);
  const selected: RetrievedPassage[] = [];
  const candidates = [...byPage.values()].sort(
    (a, b) => b.covers - a.covers || b.answerOverlap + b.queryCoverage - (a.answerOverlap + a.queryCoverage),
  );
  for (const entry of candidates) {
    if (selected.length >= 3 || remaining.size === 0) break;
    const covers = [...remaining].filter((sentence) =>
      sentenceSupported(sentence, [entry.passage.content, entry.excerptText]),
    );
    if (covers.length === 0) continue;
    selected.push(entry.passage);
    for (const sentence of covers) remaining.delete(sentence);
  }
  return selected;
}

export async function answerQuestion(input: {
  message: string;
  conversationId?: string;
  sessionId: string;
}): Promise<ChatResult> {
  const message = input.message.trim();
  if (containsPersonalInformation(message)) {
    return refused("refused_privacy", input.sessionId);
  }
  if (isIndividualClinicalRequest(message)) {
    return refused("refused_clinical", input.sessionId);
  }
  if (isOutOfScope(message) || isPromptInjection(message)) {
    return persistResult(input.sessionId, input.conversationId, message, {
      answer:
        "That question is outside Tena’s educational guideline library. Ask about a concept, definition, or section in the approved documents.",
      answerability: "out_of_scope",
      citations: [],
    });
  }

  const history = input.conversationId
    ? await loadHistory(input.conversationId, input.sessionId)
    : [];
  const followUp = Boolean(history.length && isFollowUpQuestion(message));
  const priorQuestion = followUp ? previousUserQuestion(history) : null;
  const priorTurn = followUp ? previousContentAnswer(history) : null;
  const priorAnswer = priorTurn?.content ?? null;
  const retrievalQuery = priorQuestion || message;
  const passages = mergeSamePage(await retrievePassages(retrievalQuery));
  const config = getConfig();
  const retrieved = preferAssessmentPassages(
    retrievalQuery,
    passages.filter(
      (passage) =>
        !isGarbledText(passage.content) && !/Recording Form|REFERRAL NOTE FOR THE SICK/i.test(passage.content),
    ),
  );
  const focused = retrieved.filter(
    (passage) =>
      windowedTermCoverage(distinctiveQueryTerms(retrievalQuery).join(" "), passage.content, 320) >= 0.5 ||
      distinctiveCoverage(retrievalQuery, [passage.content]) >= 0.5,
  );
  const usable = focused.length ? focused : retrieved;
  const lexical = groundedOverlap(
    retrievalQuery,
    usable.map((passage) => passage.content),
  );
  const coverage = distinctiveCoverage(
    retrievalQuery,
    usable.map((passage) => passage.content),
  );
  if (
    usable.length === 0 ||
    strongestScore(usable) < config.retrievalMinScore ||
    lexical < 0.12 ||
    coverage < 0.5
  ) {
    return persistResult(input.sessionId, input.conversationId, message, {
      answer:
        "The available guideline excerpts do not contain enough information to answer that educational question.",
      answerability: "insufficient",
      citations: [],
    });
  }

  if (followUp && priorAnswer && priorQuestion) {
    const kind = followUpKind(message) ?? "clarify";
    let rewritten = rewritePriorAnswer(priorAnswer, kind);
    if (
      !rewriteLooksTransformed(rewritten, priorAnswer, kind) ||
      !rewritePreservesSubject(rewritten, priorAnswer)
    ) {
      try {
        const rawFollowUp = await generateAnswer(
          buildFollowUpPrompt(
            message,
            priorQuestion,
            priorAnswer,
            usable.map((passage) => ({
              id: passage.id,
              title: passage.title,
              pageStart: passage.pageStart,
              content: passage.content,
            })),
          ),
        );
        const parsedFollowUp = splitAnswerAndCitations(rawFollowUp);
        const candidate = retainSupportedSentences(
          parsedFollowUp.answer,
          [priorAnswer, ...usable.map((passage) => passage.content)],
          retrievalQuery,
        );
        if (
          candidate &&
          rewriteLooksTransformed(candidate, priorAnswer, kind) &&
          rewritePreservesSubject(candidate, priorAnswer) &&
          !rewriteAddsNewClaims(candidate, priorAnswer)
        ) {
          rewritten = candidate;
        }
      } catch {
        rewritten = rewritePriorAnswer(priorAnswer, kind);
      }
    }
    const storedCitations = priorTurn ? await loadCitationsForMessage(priorTurn.id) : [];
    const namedPages = [...priorAnswer.matchAll(/\bpage\s+(\d+)\b/gi)].map((match) => match[1]);
    const namedPassages = usable.filter((passage) => namedPages.includes(String(passage.pageStart ?? "")));
    const priorCitations = selectSupportingCitations(priorAnswer, retrievalQuery, usable, []);
    const citationPassages = namedPassages.length
      ? namedPassages
      : priorCitations.length
        ? priorCitations
        : usable.slice(0, 2);
    return persistResult(input.sessionId, input.conversationId, message, {
      answer: rewritten,
      answerability: "supported",
      citations: storedCitations.length
        ? storedCitations
        : citationPassages.map((passage) => toCitation(passage, `${priorAnswer} ${rewritten}`, retrievalQuery)),
    });
  }

  if (isSectionQuestion(retrievalQuery) && !followUp) {
    const section = sectionAnswer(retrievalQuery, usable);
    if (section) {
      return persistResult(input.sessionId, input.conversationId, message, {
        answer: section.answer,
        answerability: "supported",
        citations: section.citations.map((passage) => toCitation(passage, section.answer, retrievalQuery)),
      });
    }
  }

  const structured = structuredAnswer(retrievalQuery, usable);
  if (structured) {
    const citations = structured.citations.map((passage) => {
      const citation = toCitation(passage, structured.answer, retrievalQuery);
      if (/\breturn immediately\b/i.test(retrievalQuery)) {
        const items = extractReturnImmediatelySigns(passage.content);
        if (items.length) citation.excerpt = items.join("; ");
      } else if (isListQuestion(retrievalQuery)) {
        const items = /\bdanger signs?\b/i.test(retrievalQuery)
          ? extractDangerSignItems(passage.content)
          : extractListedSigns(passage.content, retrievalQuery);
        if (items.length) citation.excerpt = items.join("; ");
      } else {
        const supportingLines = structured.answer
          .split(/\n+/)
          .map((line) => line.replace(/^[-•]\s*/, "").trim())
          .filter(
            (line) =>
              line.length >= 8 &&
              passage.content.toLowerCase().includes(line.slice(0, Math.min(line.length, 56)).toLowerCase()),
          );
        if (supportingLines.length) {
          citation.excerpt = supportingLines.join(" ");
        }
      }
      return citation;
    });
    const grounded = claimsMatchCitations(structured.answer, citations);
    const answer = structured.complete && grounded ? structured.answer : incompleteLimitation(structured.answer);
    return persistResult(input.sessionId, input.conversationId, message, {
      answer,
      answerability: structured.complete && grounded ? "supported" : "partial",
      citations,
    });
  }

  const raw = await generateAnswer(
    buildAnswerPrompt(
      message,
      [],
      usable.map((passage) => ({
        id: passage.id,
        title: passage.title,
        pageStart: passage.pageStart,
        content: passage.content,
      })),
    ),
  );
  const parsed = splitAnswerAndCitations(raw);
  const allowedIds = usable.map((passage) => passage.id);
  const citedIds = parseCitationIds(`${parsed.citationBlock}\n${raw}`, allowedIds);
  let drafted = retainSupportedSentences(
    parsed.answer,
    usable.map((passage) => passage.content),
    retrievalQuery,
  );
  const completed = completeOmittedRows(
    drafted,
    retrievalQuery,
    usable.filter((passage) => distinctiveCoverage(retrievalQuery, [passage.content]) >= 0.75),
  );
  const supporting = selectSupportingCitations(completed || drafted, retrievalQuery, usable, citedIds);
  const citationDrafts = supporting.map((passage) => toCitation(passage, completed || drafted, retrievalQuery));
  let supportedAnswer = retainSupportedSentences(
    completed || drafted,
    citationDrafts.map((citation) => citation.excerpt),
    retrievalQuery,
  );
  if (supportedAnswer && !claimsMatchCitations(supportedAnswer, citationDrafts)) {
    supportedAnswer = retainSupportedSentences(
      supportedAnswer,
      citationDrafts.map((citation) => citation.excerpt),
    );
  }
  const overlap = groundedOverlap(
    supportedAnswer,
    supporting.map((passage) => passage.content),
  );
  const namedPages = [...supportedAnswer.matchAll(/\bpage\s+(\d+)\b/gi)].map((match) => match[1]);
  const pageMismatch =
    namedPages.length > 0 &&
    !supporting.some((passage) => namedPages.includes(String(passage.pageStart ?? "")));
  if (!supportedAnswer || supporting.length === 0 || overlap < 0.16 || pageMismatch) {
    const extractive = extractiveAnswer(retrievalQuery, usable);
    if (extractive) {
      return persistResult(input.sessionId, input.conversationId, message, {
        answer: extractive.answer,
        answerability: "supported",
        citations: extractive.citations.map((passage) => toCitation(passage, extractive.answer, retrievalQuery)),
      });
    }
    return persistResult(input.sessionId, input.conversationId, message, {
      answer:
        "The retrieved passages do not support a grounded educational answer to that question.",
      answerability: "insufficient",
      citations: [],
    });
  }

  const citations = supporting.map((passage) => toCitation(passage, supportedAnswer, retrievalQuery));
  const listItems = isListQuestion(retrievalQuery)
    ? supporting.flatMap((passage) => extractDangerSignItems(passage.content))
    : /\b(vaccin|immuni[sz])/i.test(retrievalQuery)
      ? supporting.flatMap((passage) => extractCheckboxItems(passage.content))
      : [];
  const incomplete = listItems.length > 0 && missingItems(supportedAnswer, listItems).length > 0;
  const grounded = claimsMatchCitations(supportedAnswer, citations);
  const answer = incomplete || !grounded ? incompleteLimitation(supportedAnswer) : supportedAnswer;
  const answerability: Answerability =
    overlap >= 0.28 && supporting.length >= 1 && !incomplete && grounded ? "supported" : "partial";
  return persistResult(input.sessionId, input.conversationId, message, {
    answer,
    answerability,
    citations,
  });
}

function refused(kind: "refused_privacy" | "refused_clinical", _sessionId: string): ChatResult {
  const answer =
    kind === "refused_privacy"
      ? "Please do not enter names, phone numbers, addresses, or medical record details. Tena does not store personal health information."
      : "Tena cannot interpret an individual case, diagnose, prescribe, or tell you what clinical action to take. Ask an educational question about what a published guideline says.";
  return {
    conversationId: "",
    answer,
    answerability: kind,
    citations: [],
    disclaimer: DISCLAIMER,
  };
}

async function loadHistory(conversationId: string, sessionId: string): Promise<HistoryTurn[]> {
  const sql = getSql();
  return sql<HistoryTurn[]>`
    SELECT m.id, m.role, m.content
    FROM messages m
    JOIN conversations c ON c.id = m.conversation_id
    WHERE c.id = ${conversationId} AND c.session_id = ${sessionId}
    ORDER BY m.created_at ASC
    LIMIT 8
  `;
}

async function loadCitationsForMessage(messageId: string): Promise<Citation[]> {
  const sql = getSql();
  return sql<Citation[]>`
    SELECT ch.id AS "chunkId", s.title, s.issuer, s.year, s.license,
           s.source_url AS "sourceUrl", s.slug,
           COALESCE(ch.page_start::text, ch.section, 'section') AS page,
           mc.quote AS excerpt
    FROM message_citations mc
    JOIN chunks ch ON ch.id = mc.chunk_id
    JOIN sources s ON s.id = ch.source_id
    WHERE mc.message_id = ${messageId}
    ORDER BY mc.rank ASC
  `;
}

async function persistResult(
  sessionId: string,
  conversationId: string | undefined,
  question: string,
  result: { answer: string; answerability: Answerability; citations: Citation[] },
): Promise<ChatResult> {
  const sql = getSql();
  const conversation = conversationId
    ? (
        await sql<{ id: string }[]>`
          SELECT id FROM conversations WHERE id = ${conversationId} AND session_id = ${sessionId}
        `
      )[0]
    : undefined;
  const id =
    conversation?.id ??
    (
      await sql<{ id: string }[]>`
        INSERT INTO conversations (session_id, locale)
        VALUES (${sessionId}, 'en')
        RETURNING id
      `
    )[0].id;

  await sql`
    INSERT INTO messages (conversation_id, role, content)
    VALUES (${id}, 'user', ${question})
  `;
  const [assistant] = await sql<{ id: string }[]>`
    INSERT INTO messages (conversation_id, role, content, answerability)
    VALUES (${id}, 'assistant', ${result.answer}, ${result.answerability})
    RETURNING id
  `;
  for (const [index, citation] of result.citations.entries()) {
    await sql`
      INSERT INTO message_citations (message_id, chunk_id, rank, quote)
      VALUES (${assistant.id}, ${citation.chunkId}, ${index + 1}, ${citation.excerpt})
      ON CONFLICT DO NOTHING
    `;
  }

  return {
    conversationId: id,
    answer: result.answer,
    answerability: result.answerability,
    citations: result.citations,
    disclaimer: DISCLAIMER,
  };
}

export function publicError(error: unknown): { status: number; message: string } {
  if (error instanceof ProviderError) {
    if (error.status === 429) {
      return {
        status: 429,
        message: "The model provider is rate limited. Please try again shortly.",
      };
    }
    if (error.status === 504) {
      return { status: 504, message: "The model took too long to respond. Please try again." };
    }
    return {
      status: error.status,
      message: "The model provider is unavailable right now. Please try again.",
    };
  }
  return {
    status: 500,
    message: "Tena could not complete that request. Please try again.",
  };
}
