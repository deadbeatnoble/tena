import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { getSql } from "@/lib/db";
import { splitExcerpt } from "@/lib/excerpt";

export const dynamic = "force-dynamic";

export default async function SourcePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const sql = getSql();
  const [source] = await sql<
    Array<{
      id: string;
      title: string;
      issuer: string;
      year: number;
      license: string;
      licenseUrl: string;
      sourceUrl: string;
      attribution: string;
      version: string | null;
    }>
  >`
    SELECT id, title, issuer, year, license, license_url AS "licenseUrl",
           source_url AS "sourceUrl", attribution, version
    FROM sources
    WHERE slug = ${slug} AND status = 'approved'
  `;
  if (!source) notFound();
  const excerpts = await sql<
    Array<{ id: string; pageStart: number | null; section: string | null; excerpt: string }>
  >`
    SELECT id, page_start AS "pageStart", section, left(content, 420) AS excerpt
    FROM chunks
    WHERE source_id = ${source.id}
    ORDER BY ordinal ASC
    LIMIT 12
  `;

  return (
    <AppShell current="/library">
      <article className="mx-auto w-full max-w-6xl px-4 py-10 md:px-6">
        <Link href="/library" className="text-link text-sm">
          ← Back to library
        </Link>
        <div className="mt-6 grid gap-8 md:grid-cols-[minmax(0,1fr)_16rem]">
          <div>
            <p className="text-sm font-semibold text-[var(--cobalt)]">
              {source.issuer} · {source.year}
            </p>
            <h1 className="mt-2 max-w-3xl font-[family-name:var(--font-display)] text-4xl leading-tight tracking-[-0.03em]">
              {source.title}
            </h1>
            <p className="mt-4 max-w-3xl text-sm leading-6 text-[var(--muted)]">{source.attribution}</p>
          </div>
          <aside className="plate h-fit p-4 text-sm leading-6">
            {source.version ? <p className="text-[var(--muted)]">{source.version}</p> : null}
            <p className="mt-2">
              <a className="text-link" href={source.sourceUrl}>
                Original source
              </a>
            </p>
            <p className="mt-2">
              <a className="text-link" href={source.licenseUrl}>
                {source.license}
              </a>
            </p>
          </aside>
        </div>
        <h2 className="mt-12 font-[family-name:var(--font-display)] text-3xl tracking-[-0.03em]">
          Sample passages
        </h2>
        {excerpts.length === 0 ? (
          <p className="mt-6 text-[var(--muted)]">
            This document is in the library. Sample passages appear after ingest finishes.
          </p>
        ) : null}
        <div className="mt-6 space-y-5">
          {excerpts.map((excerpt) => (
            <section key={excerpt.id} className="grid gap-3 md:grid-cols-[5.5rem_minmax(0,1fr)]">
              <div className="year-mark pt-1 text-sm font-semibold text-[var(--cobalt)]">
                p. {excerpt.pageStart ?? "—"}
              </div>
              <div className="plate p-5">
                {excerpt.section ? (
                  <div className="text-sm font-semibold text-[var(--cobalt)]">{excerpt.section}</div>
                ) : null}
                <div className="excerpt-stack mt-2 max-w-[68ch] font-[family-name:var(--font-display)] text-[1.05rem] leading-7">
                  {splitExcerpt(excerpt.excerpt).map((part, index) => (
                    <p key={`${excerpt.id}-${index}`}>{part}</p>
                  ))}
                </div>
              </div>
            </section>
          ))}
        </div>
      </article>
    </AppShell>
  );
}
