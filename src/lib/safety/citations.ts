export type RetrievedChunk = {
  id: string;
  content: string;
  score: number;
};

export function parseCitationIds(raw: string, allowedIds: string[]): string[] {
  const allowed = new Set(allowedIds);
  const matches = raw.match(
    /[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/gi,
  );
  if (!matches) return [];
  const unique: string[] = [];
  for (const id of matches) {
    const normalized = id.toLowerCase();
    if (allowed.has(normalized) && !unique.includes(normalized)) {
      unique.push(normalized);
    }
  }
  return unique;
}

export function splitAnswerAndCitations(raw: string): {
  answer: string;
  citationBlock: string;
} {
  const marker = raw.search(/(?:^|\n)\s*CITATIONS\s*:/i);
  if (marker === -1) {
    const inline = raw.search(/\sCITATIONS\s*:/i);
    if (inline === -1) {
      return { answer: raw.trim(), citationBlock: "" };
    }
    return {
      answer: raw.slice(0, inline).trim(),
      citationBlock: raw.slice(inline).trim(),
    };
  }
  return {
    answer: raw.slice(0, marker).trim(),
    citationBlock: raw.slice(marker).trim(),
  };
}

export function excerpt(text: string, max = 420): string {
  const compact = text.replace(/\s+/g, " ").trim();
  if (compact.length <= max) return compact;
  return `${compact.slice(0, max - 1).trim()}…`;
}

const CLASSIFICATION_PHRASES = [
  "possible serious bacterial infection",
  "very severe disease",
  "local bacterial infection",
  "infection unlikely",
  "pneumonia",
];

const TREATMENT_MARKERS: Array<{ id: string; pattern: RegExp }> = [
  { id: "zinc", pattern: /\bzinc\b/i },
  { id: "ors", pattern: /\bors\b/i },
  { id: "amoxicillin", pattern: /\bamox[iy]cillin\b/i },
  { id: "artemether", pattern: /\bartemether\b|\bal\b/i },
  { id: "artesunate", pattern: /\bartesunate\b/i },
];

const AGE_BANDS: Array<{ id: string; pattern: RegExp }> = [
  { id: "lt7", pattern: /\b(?:less than|under|younger than)\s+7\s+days\b|\b<\s*7\s+days\b/i },
  { id: "7to59", pattern: /\b7\s*[–-]\s*59\s+days\b|\b7\s+to\s+59\s+days\b|\baged\s+7\s+to\s+59\b/i },
];

export function evidenceSegments(passage: string): string[] {
  const parts = passage
    .split(
      /(?=•\s)|(?=Fast breathing)|(?=\bIf [A-Z])|(?=\bIF [A-Z])|(?=CHECK FOR)|(?=LOOK AND FEEL)|(?=-\+\s)|(?=➜)|(?=GIVE FIRST DOSE)|(?=Assist referral)/,
    )
    .map((part) => part.replace(/\s+/g, " ").trim())
    .filter((part) => part.length >= 16);
  return parts.length ? parts : [passage.replace(/\s+/g, " ").trim()];
}

export function supportingExcerpt(answer: string, passage: string, max = 420, query = ""): string {
  const sentences = answer
    .split(/\n+/)
    .flatMap((block) => block.split(/(?<=[.!?])\s+/))
    .map((part) => part.trim())
    .filter(Boolean);
  const segments = evidenceSegments(passage);
  const focus = query || answer;
  const treatments = TREATMENT_MARKERS.filter((marker) => marker.pattern.test(focus));
  const scored = segments.map((segment) => ({
    segment,
    supported: sentences.some((sentence) => sentenceSupported(sentence, [segment])),
    coverage: Math.max(distinctiveCoverage(answer, [segment]), distinctiveCoverage(focus, [segment])),
    overlap: groundedOverlap(answer, [segment]),
  }));
  const definitionOrList = /\b(define|definition|danger signs?|list)\b/i.test(focus);
  const segmentAllowed = (segment: string) => {
    if (treatments.length > 0) {
      return treatments.every((marker) => marker.pattern.test(segment));
    }
    if (!definitionOrList) return true;
    return TREATMENT_MARKERS.every(
      (marker) => !marker.pattern.test(segment) || marker.pattern.test(answer),
    );
  };
  const listQuestion = /\bdanger signs?\b/i.test(focus);
  const supported = scored.filter((entry) => entry.supported && segmentAllowed(entry.segment));
  const bestCoverage = Math.max(0, ...scored.map((entry) => entry.coverage));
  const queryLike = scored.filter(
    (entry) => entry.coverage >= Math.max(0.67, bestCoverage) && segmentAllowed(entry.segment),
  );
  const pool = (
    listQuestion
      ? scored.filter(
          (entry) =>
            /danger sign|muac|swelling of both feet|convulsions|chest indrawing/i.test(entry.segment) &&
            !/give first dose|artesunate|amoxycillin|referral note/i.test(entry.segment),
        )
      : supported.length
        ? supported
        : queryLike.length
          ? queryLike
          : scored.filter((entry) => segmentAllowed(entry.segment))
  ).map((entry) => entry.segment);
  const ordered = [...pool].sort(
    (a, b) => groundedOverlap(answer, [b]) - groundedOverlap(answer, [a]),
  );
  const joined = listQuestion ? pool.join(" ") : ordered.join(" ");
  return excerpt(joined, listQuestion ? Math.max(max, 900) : max);
}

export function excerptSupportsAnswer(answer: string, excerpts: string[]): boolean {
  const parts = answer
    .split(/\n+/)
    .flatMap((block) => block.split(/(?<=[.!?])\s+/))
    .map((part) => part.trim())
    .filter(
      (part) =>
        part.length >= 8 &&
        !/^(in simpler language|summary|shorter explanation):?$/i.test(part) &&
        !/^the chart (lists|describes|gives|covers|says)\b/i.test(part) &&
        !/^for a child age\b/i.test(part),
    );
  if (parts.length === 0) return false;
  return parts.every((part) => sentenceSupported(part, excerpts) || /^[-•]/.test(part) && sentenceSupported(part.replace(/^[-•]\s*/, ""), excerpts));
}

function mentionedClassifications(text: string): string[] {
  const value = text.toLowerCase();
  return CLASSIFICATION_PHRASES.filter((phrase) => value.includes(phrase));
}

function mentionedAgeBands(text: string): string[] {
  return AGE_BANDS.filter((band) => band.pattern.test(text)).map((band) => band.id);
}

function segmentHasAgeBand(segment: string, bandId: string): boolean {
  const band = AGE_BANDS.find((entry) => entry.id === bandId);
  return Boolean(band?.pattern.test(segment));
}

function claimFitsSegment(claim: string, segment: string): boolean {
  const classifications = mentionedClassifications(claim);
  if (classifications.some((phrase) => !segment.toLowerCase().includes(phrase))) {
    return false;
  }
  const ages = mentionedAgeBands(claim);
  if (ages.some((band) => !segmentHasAgeBand(segment, band))) {
    return false;
  }
  if (classifications.length > 0 && ages.length > 0) {
    return classifications.every((phrase) => segment.toLowerCase().includes(phrase));
  }
  const treatments = TREATMENT_MARKERS.filter((marker) => marker.pattern.test(claim)).map((marker) => marker.id);
  if (treatments.some((id) => !TREATMENT_MARKERS.find((marker) => marker.id === id)?.pattern.test(segment))) {
    return false;
  }
  if (/\bmore than 60\b/i.test(claim) && /\b60 breaths per minute or more\b/i.test(segment)) {
    return false;
  }
  return true;
}

export function groundedOverlap(answer: string, passages: string[]): number {
  const tokens = tokenize(answer);
  if (tokens.length === 0) return 0;
  const source = new Set(passages.flatMap(tokenize));
  const hits = tokens.filter((token) => source.has(token)).length;
  return hits / tokens.length;
}

const STOPWORDS = new Set([
  "that",
  "this",
  "with",
  "from",
  "have",
  "does",
  "what",
  "which",
  "about",
  "their",
  "there",
  "when",
  "where",
  "were",
  "been",
  "will",
  "would",
  "could",
  "should",
  "into",
  "than",
  "then",
  "them",
  "they",
  "your",
  "also",
  "only",
  "over",
  "such",
  "more",
  "most",
  "some",
  "into",
]);

const GENERIC_QUERY_TERMS = new Set([
  "guideline",
  "guidelines",
  "chart",
  "booklet",
  "community",
  "child",
  "infant",
  "young",
  "sick",
  "describe",
  "described",
  "describes",
  "listed",
  "section",
  "according",
  "published",
  "recommend",
  "recommends",
  "protocol",
  "list",
  "lists",
  "explain",
  "define",
  "defines",
  "defined",
  "definition",
  "simpler",
  "language",
  "please",
  "simply",
  "wording",
  "shorter",
  "summary",
  "summarize",
  "summarise",
  "briefly",
  "brief",
]);

const FOLLOW_UP_PATTERN =
  /\b(explain that|explain this|simpler language|in simpler|plain language|say that again|what does that mean|clarify that|rephrase|shorter|summar(?:y|ise|ize)|in brief|in a few words)\b/i;

export function distinctiveQueryTerms(query: string): string[] {
  return tokenize(query).filter((token) => !GENERIC_QUERY_TERMS.has(token));
}

export function isFollowUpQuestion(query: string): boolean {
  const value = query.trim();
  if (!value) return false;
  if (FOLLOW_UP_PATTERN.test(value)) return true;
  const distinctive = distinctiveQueryTerms(value);
  return distinctive.length === 0 && /\b(that|this|those|it)\b/i.test(value);
}

export function termAppearsInText(term: string, text: string): boolean {
  const haystack = text.toLowerCase();
  const needle = term.toLowerCase();
  if (haystack.includes(needle)) return true;
  const aliases: Record<string, string[]> = {
    advice: ["advise", "advises", "advised"],
    advise: ["advice"],
    diarrhoea: ["diarrhea"],
    diarrhea: ["diarrhoea"],
    amoxicillin: ["amoxycillin"],
    amoxycillin: ["amoxicillin"],
    giving: ["give", "gives", "given"],
    give: ["giving", "gives", "given"],
    given: ["give", "gives", "giving"],
    aged: ["age"],
    checking: ["check", "checks", "checked"],
    check: ["checking", "checks", "checked"],
    caregiver: ["caretaker"],
    caretaker: ["caregiver"],
  };
  if ((aliases[needle] ?? []).some((alias) => haystack.includes(alias))) return true;
  if (needle.length >= 4) {
    const prefix = new RegExp(`\\b${needle}[a-z]*\\b`);
    if (prefix.test(haystack)) return true;
  }
  return false;
}

export function distinctiveCoverage(query: string, passages: string[]): number {
  const terms = distinctiveQueryTerms(query);
  if (terms.length === 0) return 1;
  const hits = terms.filter((term) => passages.some((passage) => termAppearsInText(term, passage)));
  return hits.length / terms.length;
}

export function windowedTermCoverage(text: string, passage: string, window = 260): number {
  const terms = tokenize(text);
  if (terms.length === 0) return 0;
  const source = passage.toLowerCase();
  let best = 0;
  for (let start = 0; start < source.length; start += Math.max(40, Math.floor(window / 3))) {
    const slice = source.slice(start, start + window);
    const hits = terms.filter((term) => termAppearsInText(term, slice)).length;
    best = Math.max(best, hits / terms.length);
    if (start + window >= source.length) break;
  }
  return best;
}

const CLAIM_GENERIC = new Set([
  ...GENERIC_QUERY_TERMS,
  "discusses",
  "discuss",
  "passage",
  "passages",
  "document",
  "documents",
  "answer",
  "states",
  "state",
  "says",
  "said",
  "including",
  "includes",
  "include",
  "following",
  "information",
  "available",
  "excerpt",
  "excerpts",
  "advises",
  "advise",
  "advice",
]);

function claimTerms(text: string): string[] {
  return tokenize(text).filter((token) => !CLAIM_GENERIC.has(token));
}

export function sentenceSupported(sentence: string, passages: string[], context = ""): boolean {
  const claim = `${context} ${sentence}`.trim();
  const terms = claimTerms(claim);
  const segments = passages.flatMap(evidenceSegments);
  if (terms.length < 4) {
    return (
      (groundedOverlap(claim, segments) >= 0.2 || terms.length === 0) &&
      segments.some((segment) => claimFitsSegment(claim, segment))
    );
  }
  return segments.some(
    (segment) =>
      windowedTermCoverage(terms.join(" "), segment, 220) >= 0.62 && claimFitsSegment(claim, segment),
  );
}

function sentenceMatchesQuery(
  sentence: string,
  query: string,
  passages: string[],
  context: string,
  kept: string[],
): boolean {
  const terms = distinctiveQueryTerms(query);
  if (terms.length === 0) return true;
  const queryTreatments = TREATMENT_MARKERS.filter((marker) => marker.pattern.test(query));
  const sentenceTreatments = TREATMENT_MARKERS.filter((marker) => marker.pattern.test(sentence));
  if (
    sentenceTreatments.some((marker) => !queryTreatments.some((queryMarker) => queryMarker.id === marker.id))
  ) {
    return false;
  }
  const segments = passages.flatMap(evidenceSegments);
  const matched = segments.some(
    (segment) =>
      sentenceSupported(sentence, [segment], context) && distinctiveCoverage(query, [segment]) >= 0.5,
  );
  if (matched) return true;
  if (kept.length === 0) return false;
  const listItem = /^[-•]/.test(sentence) || sentence.split(/\s+/).length <= 12;
  return listItem && sentenceSupported(sentence, passages, context);
}

export function retainSupportedSentences(answer: string, passages: string[], query = ""): string {
  const parts = answer
    .split(/\n+/)
    .flatMap((block) => block.split(/(?<=[.!?])\s+/))
    .map((part) => part.trim())
    .filter(Boolean);
  const kept: string[] = [];
  for (const part of parts) {
    const anaphoric = /^(this|that|these|those|it)\b/i.test(part);
    const context = anaphoric && kept.length ? kept[kept.length - 1] : "";
    if (!sentenceSupported(part, passages, context)) continue;
    if (query && !sentenceMatchesQuery(part, query, passages, context, kept)) continue;
    if (kept.some((existing) => existing.toLowerCase() === part.toLowerCase())) continue;
    kept.push(part);
  }
  return kept.join("\n").trim();
}

export function isSectionQuestion(query: string): boolean {
  return /\b(which|what)\s+section\b/i.test(query);
}

export function extractHeadings(passage: string): string[] {
  const text = passage.replace(/\s+/g, " ");
  const matches = [
    ...text.matchAll(/\bIF [A-Z][A-Z ,]{8,70}?(?= If | -|\.|$)/g),
    ...text.matchAll(/\bCHECK FOR [A-Z][A-Z ,\/]{8,70}?(?= SIGNS| ASK|\.|$)/g),
    ...text.matchAll(/\bGIVE [A-Z][A-Z ]{3,30}?(?= -|\.|$)/g),
    ...text.matchAll(/\bIf [A-Z][A-Za-z]+(?:\s+\([^)]+\))?/g),
  ].map((match) => match[0].replace(/\s+/g, " ").replace(/[-:]+$/, "").trim());
  return [...new Set(matches.filter((heading) => heading.length >= 8 && heading.length <= 80))];
}

export function omittedQueryRows(answer: string, query: string, passage: string): string[] {
  const terms = distinctiveQueryTerms(query);
  if (terms.length < 2) return [];
  return evidenceSegments(passage)
    .filter((segment) => terms.every((term) => termAppearsInText(term, segment)))
    .filter((segment) => segment.length <= 320)
    .filter((segment) => {
      const ages = mentionedAgeBands(segment);
      return ages.some((band) => !mentionedAgeBands(answer).includes(band));
    })
    .map((segment) => {
      const definition = segment.match(
        /Fast breathing \(60 breaths per minute or more\) in infants [^P]+/i,
      );
      return excerpt((definition?.[0] ?? segment.split(/➜|→/)[0] ?? segment).trim(), 240);
    });
}

export function followUpKeepsPriorClaim(sentence: string, priorAnswer: string): boolean {
  if (!priorAnswer.trim()) return true;
  return (
    groundedOverlap(sentence, [priorAnswer]) >= 0.22 || distinctiveCoverage(priorAnswer, [sentence]) >= 0.34
  );
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length > 3 && !STOPWORDS.has(token));
}
