import { readFile, writeFile } from "fs/promises";
import { existsSync } from "fs";
import { extractPdfPages, EXTRACT_VERSION } from "./src/lib/rag/extract.ts";

async function extractOne(slug: string) {
  const filePath = `data/raw/${slug}.pdf`;
  const cachePath = filePath.replace(/\.pdf$/i, `.pages-${EXTRACT_VERSION}.json`);
  if (existsSync(cachePath)) {
    console.log("already-cached", slug);
    return;
  }
  const bytes = await readFile(filePath);
  console.log("extract-start", slug, "bytes", bytes.length);
  const pages = await extractPdfPages(filePath, bytes);
  await writeFile(cachePath, JSON.stringify(pages));
  console.log("extract-done", slug, "pages", pages.length);
}

async function main() {
  await extractOne("who-complementary-feeding-2023");
  await extractOne("who-malaria-guidelines-2026");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
