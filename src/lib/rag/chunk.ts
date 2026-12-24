import { createHash } from "crypto";

export type PageText = {
  page: number;
  text: string;
};

export type TextChunk = {
  ordinal: number;
  pageStart: number;
  pageEnd: number;
  section: string | null;
  content: string;
  contentHash: string;
};

export function hashText(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function chunkPages(pages: PageText[], maxChars = 900, overlap = 120): TextChunk[] {
  const chunks: TextChunk[] = [];
  let ordinal = 0;

  for (const page of pages) {
    const cleaned = page.text.replace(/\u0000/g, " ").replace(/\s+/g, " ").trim();
    if (cleaned.length < 180) continue;
    if (isFrontMatter(cleaned)) continue;
    const section = inferSection(cleaned);
    let start = 0;
    while (start < cleaned.length) {
      let end = Math.min(cleaned.length, start + maxChars);
      if (end < cleaned.length) {
        const boundary = cleaned.lastIndexOf(" ", end);
        if (boundary > start + 180) end = boundary;
      }
      const slice = cleaned.slice(start, end).trim();
      if (slice.length >= 180) {
        chunks.push({
          ordinal,
          pageStart: page.page,
          pageEnd: page.page,
          section,
          content: slice,
          contentHash: hashText(`${page.page}:${slice}`),
        });
        ordinal += 1;
      }
      if (end >= cleaned.length) break;
      const previousStart = start;
      start = Math.max(end - overlap, start + 1);
      if (start > 0 && cleaned[start] !== " " && cleaned[start - 1] !== " ") {
        const previousSpace = cleaned.lastIndexOf(" ", start - 1);
        start = previousSpace === -1 ? 0 : previousSpace + 1;
      }
      if (start <= previousStart) {
        start = previousStart + 1;
        if (start > 0 && cleaned[start - 1] !== " ") {
          const nextSpace = cleaned.indexOf(" ", start);
          if (nextSpace !== -1) start = nextSpace + 1;
        }
      }
    }
  }

  return chunks;
}

function isFrontMatter(text: string): boolean {
  return /Creative Commons Attribution|Cataloguing-in-Publication|Suggested citation|Some rights reserved/i.test(
    text,
  );
}

function inferSection(text: string): string | null {
  const heading = text.slice(0, 80).split(/[.:]/)[0]?.trim();
  if (!heading || heading.length < 8 || heading.length > 70) return null;
  return heading;
}
