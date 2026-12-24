import { distinctiveCoverage, distinctiveQueryTerms, groundedOverlap } from "../safety/citations";

export type FollowUpKind = "simpler" | "shorter" | "summary" | "clarify";

export function followUpKind(query: string): FollowUpKind | null {
  const value = query.trim();
  if (!value) return null;
  if (/\b(simpler language|in simpler|plain language|easier language|simplify)\b/i.test(value)) {
    return "simpler";
  }
  if (/\b(shorter|more briefly|in brief|in a few words|keep it short)\b/i.test(value)) {
    return "shorter";
  }
  if (/\b(summar(?:y|ise|ize)|in short|short summary)\b/i.test(value)) {
    return "summary";
  }
  if (
    /\b(explain that|explain this|say that again|what does that mean|clarify that|rephrase)\b/i.test(value)
  ) {
    return "clarify";
  }
  const distinctive = distinctiveQueryTerms(value);
  if (distinctive.length === 0 && /\b(that|this|those|it)\b/i.test(value)) return "clarify";
  return null;
}

export function isFollowUpQuestion(query: string): boolean {
  return followUpKind(query) !== null;
}

export function isTransformedAnswer(answer: string): boolean {
  return /^(in simpler language|summary|shorter explanation):/i.test(answer.trim());
}

function stripTransformPrefix(text: string): string {
  return text.replace(/^(in simpler language|summary|shorter explanation):\s*/gim, "").trim();
}

function contentLines(text: string): string[] {
  return stripTransformPrefix(text)
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function simplifyLine(line: string): string {
  const bullet = /^[-•]\s*/.test(line);
  const plain = line
    .replace(/^[-•]\s*/, "")
    .replace(/^The retrieved chart sections for this question are\s*/i, "The chart covers this in ")
    .replace(/^The guideline passage on page (\d+) says:\s*/i, "Page $1 says: ")
    .replace(/^The chart gives this home-care advice:?\.?$/i, "The chart gives this home-care advice")
    .replace(/^The chart lists these danger signs:?$/i, "The chart lists these danger signs")
    .replace(/^The chart lists these signs:?$/i, "The chart lists these signs")
    .replace(/^The chart describes this finding in more than one age band:?$/i, "The chart describes this finding in more than one age band")
    .replace(/\bIF ANY DANGER SIGN, REFER CHILD URGENTLY TO HEALTH FACILITY\b/gi, "if any danger sign is present, refer the child urgently")
    .replace(/\bIF SICK BUT NO DANGER SIGN, TREAT AT HOME AND ADVISE CAREGIVER\b/gi, "if the child is sick but has no danger sign, treat at home and advise the caregiver")
    .replace(/\bGIVE ORS SOLUTION\b/g, "give ORS solution")
    .replace(/\bPOSSIBLE SERIOUS BACTERIAL INFECTION or VERY SEVERE DISEASE\b/gi, "possible serious bacterial infection or very severe disease")
    .replace(/\bHelp caregiver to give child\b/gi, "Help the caregiver give the child")
    .replace(/\bHelp caregiver to\b/gi, "Help the caregiver")
    .replace(/\bHelp caregiver give\b/gi, "Help the caregiver give")
    .replace(/\bHelp caregiver\b/gi, "Help the caregiver")
    .replace(/\bGive caregiver\b/gi, "Give the caregiver")
    .replace(/\buntil child\b/gi, "until the child")
    .replace(/\bAdvise to give\b/gi, "Advise giving")
    .replace(/\bGive 1 dose daily\b/gi, "Give 1 dose each day")
    .replace(/\bgive first dose now\b/gi, "give the first dose now")
    .replace(/\bShow the caregiver how to mix\b/gi, "Show the caregiver how to mix")
    .replace(/\s+/g, " ")
    .trim();
  if (bullet) return `- ${plain}`;
  if (!plain) return "";
  return /[.!?]$/.test(plain) ? plain : `${plain}.`;
}

function splitInstruction(line: string): string[] {
  const simplified = simplifyLine(line);
  if (!simplified.startsWith("- ")) return [simplified];
  return simplified
    .slice(2)
    .split(/(?<=[.!?])\s+/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => `- ${part}`);
}

function stripPageCue(text: string): string {
  return text.replace(/\s*\(Go to page \d+\)\.?/gi, "").replace(/\s+/g, " ").trim();
}

function shortenLine(line: string, kind: FollowUpKind): string {
  const simplified = stripPageCue(line.replace(/^The chart gives this home-care advice:?$/i, "The chart gives this home-care advice."));
  const bullet = /^[-•]\s*/.test(simplified);
  const body = simplified.replace(/^[-•]\s*/, "").replace(/\.$/, "");
  const sentences = body
    .split(/(?<=[.!?])\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (sentences.length <= 1) {
    const single = stripPageCue(body);
    return bullet ? `- ${single}` : `${single}.`;
  }
  const kept =
    kind === "summary"
      ? sentences.filter((sentence, index) => index === 0 || /\d/.test(sentence))
      : sentences.filter(
          (sentence, index) =>
            index <= 1 ||
            /\d/.test(sentence) ||
            /\b(breastfeed|breastmilk|breast milk|24 hours)\b/i.test(sentence),
        );
  const shortened = stripPageCue(kept.join(" "));
  const punctuated = /[.!?]$/.test(shortened) ? shortened : `${shortened}.`;
  return bullet ? `- ${punctuated}` : punctuated;
}

function uniqueLines(lines: string[]): string[] {
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const line of lines) {
    const key = line.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    kept.push(line);
  }
  return kept;
}

export function rewritePriorAnswer(priorAnswer: string, kind: FollowUpKind): string {
  const lines = uniqueLines(contentLines(priorAnswer));
  if (kind === "simpler" || kind === "clarify") {
    const rewritten = uniqueLines(lines.flatMap((line) => splitInstruction(line)));
    return `In simpler language:\n${rewritten.join("\n")}`.trim();
  }
  const shortened = uniqueLines(lines.map((line) => shortenLine(line, kind)));
  const prefix = kind === "summary" ? "Summary:" : "Shorter explanation:";
  return `${prefix}\n${shortened.join("\n")}`.trim();
}

export function rewriteKeepsPriorMeaning(rewrite: string, priorAnswer: string): boolean {
  if (!rewrite.trim() || !priorAnswer.trim()) return false;
  return (
    groundedOverlap(rewrite, [priorAnswer]) >= 0.28 || distinctiveCoverage(priorAnswer, [rewrite]) >= 0.45
  );
}

export function rewriteLooksTransformed(rewrite: string, priorAnswer: string, kind: FollowUpKind): boolean {
  if (!rewriteKeepsPriorMeaning(rewrite, priorAnswer)) return false;
  if (/^The guideline passage on page \d+ says:/i.test(rewrite.trim())) return false;
  const rewriteBody = stripTransformPrefix(rewrite);
  const priorBody = stripTransformPrefix(priorAnswer);
  if (rewriteBody === priorBody) return false;
  if (kind === "simpler" || kind === "clarify") {
    const chartNoise = (rewrite.match(/\bIF [A-Z]{3,}|-\+|➜/g) ?? []).length;
    const priorNoise = (priorAnswer.match(/\bIF [A-Z]{3,}|-\+|➜/g) ?? []).length;
    const simplerWording =
      /\b(the caregiver|the child|each day|Advise giving)\b/i.test(rewriteBody) ||
      rewriteBody.split(/\n+/).length > priorBody.split(/\n+/).length ||
      rewriteBody.toLowerCase() !== priorBody.toLowerCase();
    return chartNoise <= priorNoise && simplerWording;
  }
  return rewriteBody.length < priorBody.length || rewriteBody !== priorBody;
}

export function rewriteAddsNewClaims(rewrite: string, priorAnswer: string, passages: string[] = []): boolean {
  const allowed = `${priorAnswer} ${passages.join(" ")}`.toLowerCase();
  return distinctiveQueryTerms(rewrite).some((term) => term.length >= 4 && !allowed.includes(term));
}

export function rewritePreservesSubject(rewrite: string, priorAnswer: string): boolean {
  return distinctiveCoverage(priorAnswer, [rewrite]) >= 0.67;
}
