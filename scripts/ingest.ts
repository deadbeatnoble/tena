import { createHash } from "crypto";
import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { config } from "dotenv";
import postgres from "postgres";
import { chunkPages, hashText } from "../src/lib/rag/chunk";
import { EXTRACT_VERSION, extractPdfPages } from "../src/lib/rag/extract";
import { APPROVED_CORPUS, licenseAllowsIngest } from "../src/lib/corpus";

config({ path: ".env.local" });
config();

async function embedBatch(texts: string[]): Promise<number[][]> {
  const { embedTexts } = await import("../src/lib/providers");
  const vectors: number[][] = [];
  for (let index = 0; index < texts.length; index += 1) {
    const batch = texts.slice(index, index + 1);
    const embedded = await embedTexts(batch);
    vectors.push(...embedded);
    process.stdout.write(`\rEmbedded ${Math.min(index + batch.length, texts.length)}/${texts.length}`);
  }
  process.stdout.write("\n");
  return vectors;
}

function toVector(values: number[]): string {
  return `[${values.join(",")}]`;
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");
  const sql = postgres(url, { max: 1 });
  const rawDir = path.join(process.cwd(), "data", "raw");
  await mkdir(rawDir, { recursive: true });

  for (const document of APPROVED_CORPUS) {
    const filePath = path.join(rawDir, `${document.slug}.pdf`);
    let bytes: Buffer;
    try {
      bytes = await readFile(filePath);
      console.log(`Using cached ${document.slug}`);
    } catch {
      console.log(`Downloading ${document.slug}`);
      const response = await fetch(document.downloadUrl);
      if (!response.ok) throw new Error(`Download failed for ${document.slug}: ${response.status}`);
      bytes = Buffer.from(await response.arrayBuffer());
      await writeFile(filePath, bytes);
    }

    const pages = await extractPdfPages(filePath, bytes);
    const licenseText = pages
      .slice(0, 2)
      .map((page) => page.text)
      .join("\n");
    if (!licenseAllowsIngest(licenseText, document)) {
      console.error(`License check failed for ${document.slug}. Skipping.`);
      continue;
    }

    const checksum = createHash("sha256").update(bytes).digest("hex");
    const chunks = chunkPages(pages);
    console.log(`${document.slug}: ${chunks.length} chunks`);

    const [existing] = await sql<{ id: string; checksum: string }[]>`
      SELECT id, checksum FROM sources WHERE slug = ${document.slug}
    `;
    const [extractMeta] = await sql<{ value: string }[]>`
      SELECT value FROM app_meta WHERE key = ${`extract_version:${document.slug}`}
    `;
    if (existing?.checksum === checksum && extractMeta?.value === EXTRACT_VERSION) {
      const [{ count }] = await sql<{ count: string }[]>`
        SELECT count(*)::text AS count FROM chunks WHERE source_id = ${existing.id}
      `;
      if (Number(count) === chunks.length) {
        console.log(`${document.slug} already ingested. Skipping duplicates.`);
        continue;
      }
    }

    const vectors = await embedBatch(chunks.map((chunk) => chunk.content));

    const sourceId = existing?.id
      ? existing.id
      : (
          await sql<{ id: string }[]>`
            INSERT INTO sources (
              slug, title, issuer, year, language, license, license_url, source_url,
              attribution, version, status, checksum
            ) VALUES (
              ${document.slug}, ${document.title}, ${document.issuer}, ${document.year}, 'en',
              ${document.license}, ${document.licenseUrl}, ${document.sourceUrl},
              ${document.attribution}, ${document.version}, 'approved', ${checksum}
            )
            RETURNING id
          `
        )[0].id;

    if (existing) {
      await sql`UPDATE sources SET checksum = ${checksum}, status = 'approved' WHERE id = ${sourceId}`;
    }

    await sql`DELETE FROM chunks WHERE source_id = ${sourceId}`;
    for (const [index, chunk] of chunks.entries()) {
      const vector = toVector(vectors[index]);
      await sql`
        INSERT INTO chunks (
          source_id, ordinal, page_start, page_end, section, content, content_hash, embedding, tsv
        ) VALUES (
          ${sourceId}, ${chunk.ordinal}, ${chunk.pageStart}, ${chunk.pageEnd}, ${chunk.section},
          ${chunk.content}, ${hashText(chunk.contentHash)}, ${vector}::vector,
          to_tsvector('english', ${chunk.content})
        )
        ON CONFLICT (source_id, content_hash) DO NOTHING
      `;
    }
    await sql`
      INSERT INTO app_meta (key, value)
      VALUES ('embedding_model', ${process.env.EMBEDDING_MODEL ?? "unknown"})
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
    `;
    await sql`
      INSERT INTO app_meta (key, value)
      VALUES (${`extract_version:${document.slug}`}, ${EXTRACT_VERSION})
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
    `;
    console.log(`Ingested ${document.slug}`);
  }

  await sql.end();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
