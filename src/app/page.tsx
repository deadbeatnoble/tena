import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { HeroChart } from "@/components/HeroChart";
import { HomeMotion } from "@/components/HomeMotion";
import { APPROVED_CORPUS, SAMPLE_QUESTIONS } from "@/lib/corpus";

export default function HomePage() {
  return (
    <AppShell current="/" snapHome>
      <HomeMotion>
        <section className="home-section home-hero overflow-hidden bg-[var(--cobalt)] text-white">
          <div className="home-section-stage home-hero-grid mx-auto grid w-full max-w-6xl gap-10 px-4 py-8 md:grid-cols-[minmax(0,1.02fr)_minmax(0,0.98fr)] md:items-center md:gap-14 md:px-6 md:py-8">
            <div className="flex max-w-xl flex-col justify-center">
              <h1 className="font-[family-name:var(--font-display)] text-[clamp(2.7rem,6.4vw,5.15rem)] leading-[0.96] tracking-[-0.035em] text-balance">
                Ask the guideline. See the passage.
              </h1>
              <p className="mt-6 max-w-md text-lg leading-8 text-[#d5e2f4] md:text-xl md:leading-8">
                Tena answers questions from published WHO guidelines and keeps every grounded reply tied
                to the source page.
              </p>
              <div className="mt-9 flex flex-wrap gap-3">
                <Link href="/ask" className="btn btn-saffron min-h-12 px-5 text-base">
                  Ask a question
                </Link>
                <Link href="/library" className="btn btn-on-cobalt min-h-12 px-5 text-base">
                  Open the library
                </Link>
              </div>
            </div>
            <HeroChart className="home-hero-chart" />
            <a href="#questions" className="home-scroll-cue md:col-span-2">
              Scroll for a question, the method, and the library
            </a>
          </div>
        </section>

        <section id="questions" className="home-section">
          <div className="home-section-stage mx-auto grid w-full max-w-6xl gap-10 px-4 py-12 md:grid-cols-[0.78fr_1.22fr] md:items-center md:gap-16 md:px-6">
            <div>
              <h2 className="font-[family-name:var(--font-display)] text-4xl tracking-[-0.03em] md:text-5xl">
                Start with a real question
              </h2>
              <p className="mt-4 max-w-sm text-lg leading-8 text-[var(--muted)]">
                Each question opens Ask and stays inside the published guideline text.
              </p>
            </div>
            <div className="surface-card divide-y divide-[var(--line)] border border-[var(--line)] bg-[var(--card)] p-2">
              {SAMPLE_QUESTIONS.map((question) => (
                <Link
                  key={question}
                  href={`/ask?q=${encodeURIComponent(question)}`}
                  className="question-link"
                >
                  <span>{question}</span>
                </Link>
              ))}
            </div>
          </div>
        </section>

        <section id="grounded" className="home-section bg-[var(--card)]">
          <div className="home-section-stage mx-auto grid w-full max-w-6xl gap-10 px-4 py-12 md:grid-cols-[0.9fr_1.1fr] md:items-center md:gap-16 md:px-6">
            <div>
              <h2 className="font-[family-name:var(--font-display)] text-4xl tracking-[-0.03em] md:text-5xl">
                How a reply is grounded
              </h2>
              <p className="mt-4 max-w-md text-lg leading-8 text-[var(--muted)]">
                Tena retrieves passages from the approved library, drafts from those passages, and attaches
                citations. If the excerpts are not enough, it says so.
              </p>
            </div>
            <ol className="divide-y divide-[var(--line)] border-y border-[var(--line)]">
              <li className="py-6">
                <p className="text-xl font-semibold text-[var(--cobalt)]">Retrieve</p>
                <p className="mt-2 text-lg leading-8 text-[var(--muted)]">
                  The question is matched to passages in the approved guideline library.
                </p>
              </li>
              <li className="py-6">
                <p className="text-xl font-semibold text-[var(--cobalt)]">Answer</p>
                <p className="mt-2 text-lg leading-8 text-[var(--muted)]">
                  The reply stays with what those passages support.
                </p>
              </li>
              <li className="py-6">
                <p className="text-xl font-semibold text-[var(--cobalt)]">Cite</p>
                <p className="mt-2 text-lg leading-8 text-[var(--muted)]">
                  Each citation opens the excerpt, page, issuer, and license.
                </p>
              </li>
            </ol>
          </div>
        </section>

        <section id="booklets" className="home-section home-section-library">
          <div className="home-section-stage mx-auto w-full max-w-6xl px-4 py-10 md:px-6 md:py-12">
            <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
              <div>
                <h2 className="font-[family-name:var(--font-display)] text-4xl tracking-[-0.03em] md:text-5xl">
                  Guideline library
                </h2>
                <p className="mt-4 max-w-2xl text-lg leading-8 text-[var(--muted)]">
                  The published WHO guidelines in the library. Scroll to see every document.
                </p>
              </div>
              <Link href="/library" className="btn btn-secondary min-h-12 shrink-0 px-5">
                Open the library
              </Link>
            </div>
            <div className="mt-8 grid gap-4 md:grid-cols-2">
              {APPROVED_CORPUS.map((document) => (
                <Link
                  key={document.slug}
                  href={`/library/${document.slug}`}
                  className="plate grid min-h-36 grid-cols-[5.75rem_minmax(0,1fr)] overflow-hidden hover:border-[var(--cobalt)]"
                >
                  <div className="flex flex-col justify-between bg-[var(--cobalt)] p-3 text-white md:p-4">
                    <span className="year-mark font-[family-name:var(--font-display)] text-2xl leading-none md:text-3xl">
                      {document.year}
                    </span>
                    <span className="text-[0.65rem] leading-4 text-[#d5e2f4]">{document.license}</span>
                  </div>
                  <div className="p-4 md:p-5">
                    <p className="text-sm font-semibold text-[var(--cobalt)]">{document.issuer}</p>
                    <h3 className="mt-1 font-[family-name:var(--font-display)] text-xl leading-tight md:text-2xl">
                      {document.title}
                    </h3>
                    <p className="mt-2 text-sm text-[var(--muted)]">{document.version}</p>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      </HomeMotion>
    </AppShell>
  );
}
