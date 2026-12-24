import {
  distinctiveCoverage,
  distinctiveQueryTerms,
  termAppearsInText,
} from "../safety/citations";

export type ChartRow = {
  text: string;
  ages: string[];
  classification: string;
};

const AGE_PATTERNS: Array<{ id: string; pattern: RegExp }> = [
  { id: "lt7", pattern: /\b(?:less than|under|younger than)\s+7\s+days\b|\b<\s*7\s+days\b/i },
  { id: "7to59", pattern: /\b7\s*[–-]\s*59\s+days\b|\b7\s+to\s+59\s+days\b/i },
];

const CLASSIFICATIONS = [
  "possible serious bacterial infection",
  "very severe disease",
  "severe pneumonia",
  "clinical severe infection",
  "critical illness",
  "local bacterial infection",
  "infection unlikely",
  "pneumonia",
];

export function isListQuestion(query: string): boolean {
  return /\b((what|which)\s+(danger\s+)?signs?|danger signs?|list(s|ed)?)\b/i.test(query);
}

export function isDefinitionQuestion(query: string): boolean {
  return /\b(define[sd]?|definition|what does .+\bsay about|how does .+\b(define|describe))\b/i.test(query);
}

export function isHomeCareQuestion(query: string): boolean {
  return (
    /\bhome[- ]care\b/i.test(query) ||
    (/\b(advice|advise|treat at home|at home|treating)\b/i.test(query) &&
      /\b(diarrhoea|diarrhea|feeding|ors|zinc|cough|fever|pneumonia|fast breathing)\b/i.test(query))
  );
}

export function isZincQuestion(query: string): boolean {
  return /\bzinc\b/i.test(query);
}

export function extractZincLines(passage: string): string[] {
  const text = passage.replace(/\s+/g, " ");
  if (!/\bzinc\b/i.test(text)) return [];
  return text
    .split(/(?=-\+)|(?=➜)|(?=•)/)
    .map((line) =>
      line
        .replace(/\s+/g, " ")
        .replace(/\s+If (Fever|Fast Breathing|Diarrhoea|Diarrhea|Cough|at risk|lives)\b.*$/i, "")
        .trim(),
    )
    .filter((line) => /\bzinc\b/i.test(line) && line.length >= 24 && line.length <= 280);
}

export function isFeedingQuestion(query: string): boolean {
  return /\bfeed(ing)?\b/i.test(query);
}

export function mentionsReferralRefused(query: string): boolean {
  return /\breferral (is )?(refused|not feasible)\b/i.test(query);
}

export function isAssessmentPrompt(item: string): boolean {
  return (
    /\?/.test(item) ||
    /\b(LOOK AND FEEL|LOOK:|ASK:|CHECK FOR|When did|Look for|Look at)\b/i.test(item)
  );
}

export function extractCheckboxItems(passage: string): string[] {
  const text = passage.replace(/\s+/g, " ").trim();
  const scoped = text.split(/\b(?:ASK:|LOOK AND FEEL:)\b/i)[0] ?? text;
  const parts = scoped
    .split(/(?:^|\s)(?:D|•)\s+/)
    .slice(1)
    .map((part) =>
      part
        .replace(/\s*(?:-\+|➜|Assist referral|GIVE FIRST DOSE|IF ANY DANGER SIGN, REFER).*$/i, "")
        .replace(/\s+/g, " ")
        .trim(),
    )
    .filter((part) => part.length >= 8 && part.length <= 140)
    .filter((part) => !isAssessmentPrompt(part));
  return [...new Set(parts)];
}

export function extractReturnImmediatelySigns(passage: string): string[] {
  const text = passage.replace(/\s+/g, " ");
  const start = text.search(/return immediately if/i);
  if (start < 0) return [];
  const block = text.slice(start, start + 520);
  return block
    .split(/(?=➜)|(?=•)|(?=Palms or soles)|(?=WHEN TO RETURN)/)
    .map((line) =>
      line
        .replace(/^[^A-Za-z]+/, "")
        .replace(/\s*WHEN TO RETURN.*$/i, "")
        .replace(/\s+/g, " ")
        .trim(),
    )
    .filter((line) => line.length >= 8 && line.length <= 80)
    .filter((line) => !/return immediately if|when to return|counsel the mother|management of/i.test(line));
}

export function extractListedSigns(passage: string, query: string): string[] {
  const danger = extractDangerSignItems(passage);
  if (danger.length >= 4) return danger;
  if (/Recording Form|REFERRAL NOTE/i.test(passage)) return [];
  const terms = distinctiveQueryTerms(query);
  const items = extractCheckboxItems(passage).filter((item) =>
    terms.some((term) => termAppearsInText(term, item)),
  );
  const signs = items.filter((item) => !/^no\s+\w+/i.test(item));
  return signs.length >= 2 ? signs : [];
}

export function extractDangerSignItems(passage: string): string[] {
  if (!/DANGER SIGN/i.test(passage)) return [];
  const start = passage.search(/IF ANY DANGER SIGN/i);
  const block = start >= 0 ? passage.slice(start) : passage;
  const end = block.search(/Assist referral|GIVE FIRST DOSE/i);
  const scoped = end >= 0 ? block.slice(0, end) : block;
  return extractCheckboxItems(scoped).filter(
    (item) => !/^for child age\b/i.test(item) && !/^if any danger sign/i.test(item),
  );
}

export function extractAgeBandRows(passage: string, query: string): ChartRow[] {
  const terms = distinctiveQueryTerms(query).filter((term) => term.length >= 4);
  if (terms.length === 0) return [];
  const text = passage.replace(/\s+/g, " ");
  const rows: ChartRow[] = [];
  const bullets = text.split(/•/).slice(1);
  for (const bullet of bullets) {
    const window = bullet.replace(/\s+/g, " ").trim().slice(0, 260);
    if (!terms.some((term) => termAppearsInText(term, window))) continue;
    const ages = AGE_PATTERNS.filter((band) => band.pattern.test(window)).map((band) => band.id);
    if (ages.length === 0) continue;
    const classification =
      CLASSIFICATIONS.find((phrase) => window.toLowerCase().includes(phrase)) ?? "";
    const definition = window.split(/➜|Give |Advise /)[0]?.trim() ?? window;
    const rowText = classification && !definition.toLowerCase().includes(classification)
      ? `${definition} ${classification.toUpperCase()}`
      : definition;
    if (!rows.some((row) => row.text.toLowerCase() === rowText.toLowerCase())) {
      rows.push({ text: rowText, ages, classification });
    }
  }
  return rows;
}

export function extractConditionBlock(passage: string, query: string): string | null {
  const text = passage.replace(/\s+/g, " ");
  const conditions = ["diarrhoea", "diarrhea", "fever", "fast breathing", "pneumonia", "cough"];
  const named = conditions.find((condition) => new RegExp(`\\b${condition}\\b`, "i").test(query));
  if (!named) return null;
  const aliases =
    named === "diarrhea" || named === "diarrhoea"
      ? "diarrhoea|diarrhea"
      : named === "pneumonia" || named === "fast breathing"
        ? "(?:Fast Breathing|fast breathing|pneumonia)"
        : named;
  const start = text.search(new RegExp(`\\bIf ${aliases}\\b`, "i"));
  if (start < 0) {
    if (/\bgive ors solution\b/i.test(text) && /diarrhoea|diarrhea/i.test(query)) {
      return text;
    }
    return null;
  }
  const rest = text.slice(start);
  const next = rest.slice(3).search(/\bIf (Fever|Fast Breathing|Diarrhoea|Diarrhea|at risk|lives|Yellow)\b/i);
  return (next >= 0 ? rest.slice(0, next + 3) : rest).trim();
}

export function extractHomeCareLines(passage: string, query: string): string[] {
  const block = extractConditionBlock(passage, query) ?? "";
  const source = block || passage.replace(/\s+/g, " ");
  const wantsHome = isHomeCareQuestion(query) || /\b(diarrhoea|diarrhea|ors)\b/i.test(query);
  if (!wantsHome) return [];
  const lines = source
    .split(/(?=-\+)|(?=➜)|(?=•)/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line.length >= 24 && line.length <= 280);
  const relevant = lines.filter((line) => {
    if (/\b(referred|until departure|on the way to the health facility)\b/i.test(line) && isHomeCareQuestion(query)) {
      return false;
    }
    if (/\breferr/i.test(line) && !/\bhome\b/i.test(line) && !isHomeCareQuestion(query)) return false;
    if (/\btreated at home\b/i.test(source) && /\breferred\b/i.test(line) && !/\bhome\b/i.test(line)) {
      return false;
    }
    return distinctiveCoverage(query, [line, source]) >= 0.34 || /\b(ors|zinc|breastfeed|loose stool)\b/i.test(line);
  });
  if (/\bGIVE ORS SOLUTION\b/i.test(passage) && /diarrhoea|diarrhea|ors/i.test(query)) {
    const home = passage.replace(/\s+/g, " ");
    const homeStart = home.search(/For child with diarrhoea to be treated at home/i);
    const homeBlock = homeStart >= 0 ? home.slice(homeStart) : home;
    const extra = homeBlock
      .split(/(?=-\+)|(?=➜)/)
      .map((line) => line.replace(/\s+/g, " ").trim())
      .filter(
        (line) =>
          line.length >= 24 &&
          !/\bbe(?:ing)? referred\b/i.test(line) &&
          !/\buntil departure\b/i.test(line) &&
          !/\bon the way to the health facility\b/i.test(line),
      );
    return [...new Set([...relevant, ...extra])];
  }
  return [...new Set(relevant)];
}

export function extractFeedingLines(passage: string): string[] {
  const text = passage.replace(/\s+/g, " ");
  if (!/\b(feed|breastfeed|breast milk|feeding problem|feeding recommendations)\b/i.test(text)) {
    return [];
  }
  return text
    .split(/(?=•)|(?=➜)|(?=-\+)|(?=−)/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line.length >= 28 && line.length <= 240)
    .filter((line) => /\b(feed|breastfeed|breast milk|breastmilk|colostrum|formula)\b/i.test(line))
    .filter((line) => !/^THEN, CHECK FOR A FEEDING PROBLEM/i.test(line))
    .filter((line) => !/^SIGNS CLASSIFY/i.test(line))
    .filter((line) => !/\?$/.test(line))
    .filter((line) => /\b(advise|breastfeed|feed from|exclusively|do not give|colostrum|formula|home care)\b/i.test(line))
    .slice(0, 8);
}

export function itemCovered(answer: string, item: string): boolean {
  const terms = distinctiveQueryTerms(item).filter((term) => term.length >= 4);
  if (terms.length === 0) return answer.toLowerCase().includes(item.toLowerCase().slice(0, 18));
  const hits = terms.filter((term) => termAppearsInText(term, answer)).length;
  return hits / terms.length >= 0.67;
}

export function missingItems(answer: string, items: string[]): string[] {
  return items.filter((item) => !itemCovered(answer, item));
}

export function isReferralRefusedPathway(content: string): boolean {
  return /\bIF REFERRAL IS REFUSED OR NOT FEASIBLE,\s+(further assess|TREAT THE SICK)/i.test(content);
}

export function preferAssessmentPassages<T extends { content: string }>(query: string, passages: T[]): T[] {
  if (mentionsReferralRefused(query)) return passages;
  const assessment = passages.filter((passage) => !isReferralRefusedPathway(passage.content));
  return assessment.length ? assessment : passages;
}
