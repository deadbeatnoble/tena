import { spawnSync } from "child_process";
import path from "path";
import { extractText, getDocumentProxy } from "unpdf";
import type { PageText } from "./chunk";

export const EXTRACT_VERSION = "7-ocr-overlap-repair";

const SHORT_OK = new Set([
  "a",
  "i",
  "am",
  "an",
  "as",
  "at",
  "be",
  "by",
  "do",
  "he",
  "if",
  "in",
  "is",
  "it",
  "me",
  "ml",
  "mg",
  "my",
  "no",
  "of",
  "on",
  "or",
  "so",
  "to",
  "up",
  "us",
  "we",
  "by",
  "cc",
  "nc",
  "sa",
  "tb",
  "go",
  "al",
  "ox",
]);

export function isGarbledText(text: string): boolean {
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length < 12) return false;
  if (letterFragments(tokens) < 4) return false;
  return garbledScore(text) >= 0.08 || brokenWordCount(tokens) >= 4;
}

function letterFragments(tokens: string[]): number {
  return tokens.filter((token) => {
    if (token.length === 1) return /[b-ce-hj-np-tv-z]/.test(token);
    return token.length === 2 && /[a-z]/.test(token) && !SHORT_OK.has(token);
  }).length;
}

function brokenWordCount(tokens: string[]): number {
  return tokens.filter(
    (token) =>
      token.length >= 4 &&
      !/[aeiou]/.test(token) &&
      /[a-z]/.test(token) &&
      !["http", "https", "www"].includes(token),
  ).length;
}

function garbledScore(text: string): number {
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return 1;
  return letterFragments(tokens) / tokens.length;
}

function repairOcrText(text: string): string {
  return text
    .replace(/\btke\b/gi, "the")
    .replace(/\bkulf\b/gi, "half")
    .replace(/\balf tablet\b/gi, "half tablet")
    .replace(/\bkelp tke\b/gi, "help the")
    .replace(/\bkelp\b/gi, "help")
    .replace(/Wash your Funds/gi, "Wash your hands")
    .replace(/\bms not swallowed\b/gi, "has not swallowed")
    .replace(/\bOPVO\b/g, "OPV0")
    .replace(/\bOPVI\b/g, "OPV1")
    .replace(/\bILLNESSS\b/g, "ILLNESS")
    .replace(/\b([A-Za-z]{3,})-\s+([a-z]{2,})\b/g, "$1$2");
}

export function repairExtractedPage(text: string): string {
  return repairOcrText(text)
    .replace(/\s*To give ORS solution\s+o to ge \d+\s*$/i, "")
    .replace(/\bo to ge \d+\b/gi, "")
    .replace(/use a spoon to half tablet into a spoon/gi, "put the tablet or half tablet into a spoon")
    .replace(/use a spoon to [a-z] [a-z] tablet into a spoon/gi, "put the tablet or half tablet into a spoon")
    .replace(/use a spoon to tablet into a spoon/gi, "put the tablet or half tablet into a spoon")
    .replace(/use a spoon to c(?:rush)?(?: the)? tablet/gi, "use a spoon to crush the tablet")
    .replace(
      /(put the tablet or half tablet into a spoon with breast milk or water\.\s*The tablet will dissolve\.\s*)+/gi,
      "put the tablet or half tablet into a spoon with breast milk or water. The tablet will dissolve. ",
    )
    .replace(/[ \t]+\n/g, "\n")
    .trim();
}

export function hasMaterialOcrDamage(text: string): boolean {
  return /\b(alf tablet|kulf|tke|kelp|OPVO|OPVI|ILLNESSS)\b/.test(text);
}

function ocrPdfPage(pdfPath: string, page: number): string | null {
  if (process.platform !== "win32") return null;
  const script = path.join(process.cwd(), "scripts", "ocr-pdf-page.ps1");
  const result = spawnSync(
    "powershell",
    ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script, "-PdfPath", pdfPath, "-Page", String(page)],
    { encoding: "utf8", timeout: 30000, windowsHide: true },
  );
  if (result.status !== 0) return null;
  const text = (result.stdout || "").trim();
  return text.length >= 40 ? text : null;
}

export async function extractPdfPages(pdfPath: string, bytes: Buffer): Promise<PageText[]> {
  const pdf = await getDocumentProxy(new Uint8Array(bytes));
  const extracted = await extractText(pdf, { mergePages: false });
  const pages: PageText[] = extracted.text.map((text, index) => ({
    page: index + 1,
    text: repairExtractedPage(text),
  }));

  for (const page of pages) {
    if (!isGarbledText(page.text) && !hasMaterialOcrDamage(page.text)) continue;
    if (/CC BY-NC-SA 3\.0 IGO/i.test(page.text) && /Creative Commons/i.test(page.text)) continue;
    let repaired = ocrPdfPage(pdfPath, page.page);
    if (!repaired) continue;
    let cleaned = repairExtractedPage(repaired);
    if (isGarbledText(cleaned) || hasMaterialOcrDamage(cleaned) || /\b[a-z] [a-z] tablet\b/i.test(cleaned)) {
      const retry = ocrPdfPage(pdfPath, page.page);
      if (retry) {
        const retried = repairExtractedPage(retry);
        if (
          garbledScore(retried) < garbledScore(cleaned) ||
          (!hasMaterialOcrDamage(retried) && hasMaterialOcrDamage(cleaned)) ||
          (!/\b[a-z] [a-z] tablet\b/i.test(retried) && /\b[a-z] [a-z] tablet\b/i.test(cleaned))
        ) {
          cleaned = retried;
        }
      }
    }
    if (
      !isGarbledText(cleaned) ||
      garbledScore(cleaned) < garbledScore(page.text) ||
      hasMaterialOcrDamage(page.text)
    ) {
      page.text = cleaned;
    }
  }

  return pages;
}
