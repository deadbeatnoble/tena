import { createHash } from "crypto";
import { mkdir, readFile, writeFile } from "fs/promises";
import { existsSync } from "fs";
import path from "path";
import { config } from "dotenv";
import postgres from "postgres";
import { chunkPages, hashText, type PageText, type TextChunk } from "../src/lib/rag/chunk";
import { EXTRACT_VERSION, extractPdfPages } from "../src/lib/rag/extract";
import { APPROVED_CORPUS, licenseAllowsIngest } from "../src/lib/corpus";

config({ path: ".env.local" });
config();

const GEMINI_EMBEDS_PER_MINUTE = 80;
const GEMINI_BATCH_SIZE = 10;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

function isRateLimit(error: unknown): boolean {
  if (error && typeof error === "object" && "status" in error && Number(error.status) === 429) {
    return true;
  }
  return /429|RESOURCE_EXHAUSTED|rate limit/i.test(errorMessage(error));
}

function isDailyQuota(error: unknown): boolean {
  return /per day|requests per day|\bRPD\b/i.test(errorMessage(error));
}

class EmbedPacer {
  private windowStart = Date.now();
  private used = 0;

  constructor(private readonly enabled: boolean) {}

  async take(count: number) {
    if (!this.enabled) return;
    const now = Date.now();
    if (now - this.windowStart >= 60_000) {
      this.windowStart = now;
      this.used = 0;
    }
    if (this.used + count > GEMINI_EMBEDS_PER_MINUTE) {
      console.log("Waiting 61s to stay under the Gemini embed rate limit.");
      await sleep(61_000);
      this.windowStart = Date.now();
      this.used = 0;
    }
    this.used += count;
  }
}

async function embedWithRetry(texts: string[]): Promise<number[][]> {
  const { embedTexts } = await import("../src/lib/providers");
  let attempt = 0;
  while (true) {
    try {
      return await embedTexts(texts);
    } catch (error) {
      if (!isRateLimit(error) || isDailyQuota(error) || attempt >= 8) throw error;
      attempt += 1;
      const waitMs = 60_000;
      console.log(`Embed rate limited. Retrying in ${waitMs / 1000}s (attempt ${attempt}/8).`);
      await sleep(waitMs);
    }
  }
}

function toVector(values: number[]): string {
  return `[${values.join(",")}]`;
}

async function insertChunk(
  sql: postgres.Sql,
  sourceId: string,
  chunk: TextChunk,
  vector: number[],
) {
  await sql`
    INSERT INTO chunks (
      source_id, ordinal, page_start, page_end, section, content, content_hash, embedding, tsv
    ) VALUES (
      ${sourceId}, ${chunk.ordinal}, ${chunk.pageStart}, ${chunk.pageEnd}, ${chunk.section},
      ${chunk.content}, ${hashText(chunk.contentHash)}, ${toVector(vector)}::vector,
      to_tsvector('english', ${chunk.content})
    )
    ON CONFLICT (source_id, content_hash) DO NOTHING
  `;
}

async function loadPages(filePath: string, bytes: Buffer, slug: string): Promise<PageText[]> {
  const cachePath = filePath.replace(/\.pdf$/i, `.pages-${EXTRACT_VERSION}.json`);
  if (existsSync(cachePath)) {
    const cached = JSON.parse(await readFile(cachePath, "utf8")) as PageText[];
    if (Array.isArray(cached) && cached.length > 0) {
      console.log(`Using cached pages for ${slug}`);
      return cached;
    }
  }
  const pages = await extractPdfPages(filePath, bytes);
  await writeFile(cachePath, JSON.stringify(pages));
  return pages;
}

function databaseHost(url: string): string {
  try {
    return new URL(url.replace(/^postgres(ql)?:/, "http:")).host;
  } catch {
    return "unknown-host";
  }
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");
  const sql = postgres(url, { max: 1 });
  const rawDir = path.join(process.cwd(), "data", "raw");
  await mkdir(rawDir, { recursive: true });
  const embeddingProvider = process.env.EMBEDDING_PROVIDER ?? process.env.LLM_PROVIDER ?? "unknown";
  const embeddingModel = process.env.EMBEDDING_MODEL ?? "unknown";
  const geminiEmbeds = embeddingProvider === "gemini";
  const batchSize = geminiEmbeds ? GEMINI_BATCH_SIZE : embeddingProvider === "ollama" ? 8 : 1;
  const pacer = new EmbedPacer(geminiEmbeds);
  const maxNewChunks = Number.parseInt(process.env.INGEST_MAX_NEW_CHUNKS ?? "0", 10);
  let embeddedThisRun = 0;

  console.log(`Ingesting into ${databaseHost(url)} with ${embeddingProvider}/${embeddingModel}`);

  const [embedMeta] = await sql<{ value: string }[]>`
    SELECT value FROM app_meta WHERE key = 'embedding_model'
  `;
  if (embedMeta?.value && embedMeta.value !== embeddingModel) {
    if (process.env.INGEST_REBUILD_EMBEDDINGS !== "1") {
      throw new Error(
        `Database embeddings are ${embedMeta.value}, but EMBEDDING_MODEL is ${embeddingModel}. Refusing to mix vector spaces. Set INGEST_REBUILD_EMBEDDINGS=1 to rebuild.`,
      );
    }
    console.log(
      `Embedding model changed from ${embedMeta.value} to ${embeddingModel}. Rebuilding stored vectors.`,
    );
    await sql`DELETE FROM chunks`;
  }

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

    const pages = await loadPages(filePath, bytes, document.slug);
    const licenseText = pages
      .slice(0, 4)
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

    let sourceId = existing?.id;
    if (!sourceId) {
      sourceId = (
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
    } else {
      const extractChanged = Boolean(extractMeta?.value) && extractMeta.value !== EXTRACT_VERSION;
      if (existing.checksum !== checksum || extractChanged) {
        await sql`UPDATE sources SET checksum = ${checksum}, status = 'approved' WHERE id = ${sourceId}`;
        await sql`DELETE FROM chunks WHERE source_id = ${sourceId}`;
      }
    }

    const stored = await sql<{ content_hash: string }[]>`
      SELECT content_hash FROM chunks WHERE source_id = ${sourceId}
    `;
    const storedHashes = new Set(stored.map((row) => row.content_hash));
    const expectedHashes = new Set(chunks.map((chunk) => hashText(chunk.contentHash)));
    const extraHashes = [...storedHashes].filter((hash) => !expectedHashes.has(hash));
    if (extraHashes.length > 0) {
      await sql`DELETE FROM chunks WHERE source_id = ${sourceId}`;
      storedHashes.clear();
    }

    if (existing?.checksum === checksum && storedHashes.size === chunks.length) {
      await sql`
        INSERT INTO app_meta (key, value)
        VALUES (${`extract_version:${document.slug}`}, ${EXTRACT_VERSION})
        ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
      `;
      console.log(`${document.slug} already ingested. Skipping duplicates.`);
      continue;
    }

    const pending = chunks.filter((chunk) => !storedHashes.has(hashText(chunk.contentHash)));
    const remainingBudget =
      maxNewChunks > 0 ? Math.max(0, maxNewChunks - embeddedThisRun) : pending.length;
    const work = pending.slice(0, remainingBudget);
    console.log(`${document.slug}: embedding ${work.length} of ${pending.length} remaining chunks`);

    for (let index = 0; index < work.length; index += batchSize) {
      const batch = work.slice(index, index + batchSize);
      await pacer.take(batch.length);
      const vectors = await embedWithRetry(batch.map((chunk) => chunk.content));
      if (vectors.length !== batch.length) {
        throw new Error(`Embedding count mismatch for ${document.slug}`);
      }
      for (const [offset, chunk] of batch.entries()) {
        await insertChunk(sql, sourceId, chunk, vectors[offset]);
      }
      embeddedThisRun += batch.length;
      const done = Math.min(index + batch.length, work.length);
      process.stdout.write(`\rEmbedded ${done}/${work.length}`);
    }
    if (work.length > 0) process.stdout.write("\n");

    if (work.length < pending.length) {
      console.log(
        `${document.slug}: paused with ${pending.length - work.length} chunks left. Re-run ingest to resume.`,
      );
      await sql.end();
      process.exit(2);
    }

    const [{ count }] = await sql<{ count: string }[]>`
      SELECT count(*)::text AS count FROM chunks WHERE source_id = ${sourceId}
    `;
    if (Number(count) !== chunks.length) {
      throw new Error(
        `${document.slug} stored ${count} chunks, expected ${chunks.length}. Re-run ingest to resume.`,
      );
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
