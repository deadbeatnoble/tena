import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { getSql } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function LibraryPage() {
  let sources: Array<{
    slug: string;
    title: string;
    issuer: string;
    year: number;
    license: string;
    attribution: string;
    sourceUrl: string;
    version?: string;
  }> = [];
  let error = "";
  try {
    const sql = getSql();
    sources = await sql`
      SELECT slug, title, issuer, year, license, attribution, source_url AS "sourceUrl", version
      FROM sources
      WHERE status = 'approved'
      ORDER BY year DESC, title ASC
    `;
  } catch {
    error = "The library is unavailable until the database is migrated and seeded.";
  }

  return (
    <AppShell current="/library">
      <section className="mx-auto w-full max-w-6xl px-4 py-10 md:px-6">
        <h1 className="font-[family-name:var(--font-display)] text-4xl tracking-[-0.03em] md:text-5xl">
          Guideline library
        </h1>
        <p className="mt-3 max-w-2xl text-[var(--muted)]">
          Published WHO guidelines with verified reuse licenses.
        </p>
        {error ? (
          <p className="mt-6 text-[var(--danger)]" role="alert">
            {error}
          </p>
        ) : null}
        {!error && sources.length === 0 ? (
          <p className="mt-6 text-[var(--muted)]">No approved sources have been ingested yet.</p>
        ) : null}
        <div className="mt-8 grid gap-5">
          {sources.map((source) => (
            <Link
              key={source.slug}
              href={`/library/${source.slug}`}
              className="plate grid overflow-hidden hover:border-[var(--cobalt)] md:grid-cols-[8rem_minmax(0,1fr)]"
            >
              <div className="flex items-end bg-[var(--cobalt)] p-5 text-white md:min-h-44 md:items-start">
                <span className="year-mark font-[family-name:var(--font-display)] text-4xl leading-none">
                  {source.year}
                </span>
              </div>
              <div className="p-5 md:p-6">
                <p className="text-sm font-semibold text-[var(--cobalt)]">{source.issuer}</p>
                <h2 className="mt-1 font-[family-name:var(--font-display)] text-2xl leading-tight">
                  {source.title}
                </h2>
                <p className="mt-3 text-sm text-[var(--muted)]">{source.license}</p>
                {source.version ? (
                  <p className="mt-1 text-sm text-[var(--muted)]">{source.version}</p>
                ) : null}
                <p className="mt-3 line-clamp-2 text-sm leading-6 text-[var(--muted)]">{source.attribution}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>
    </AppShell>
  );
}
