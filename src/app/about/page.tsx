import { AppShell } from "@/components/AppShell";
import { APPROVED_CORPUS } from "@/lib/corpus";

export default function AboutPage() {
  return (
    <AppShell current="/about">
      <article className="mx-auto w-full max-w-6xl px-4 py-10 md:px-6">
        <h1 className="font-[family-name:var(--font-display)] text-4xl tracking-[-0.03em] md:text-5xl">
          About Tena
        </h1>
        <p className="mt-4 max-w-2xl text-lg leading-7 text-[var(--muted)]">
          Tena answers questions from published WHO child-health guidelines and shows the passages
          behind each grounded reply.
        </p>
        <p className="mt-3 max-w-2xl leading-7 text-[var(--muted)]">
          It is independent and is not affiliated with WHO, UNICEF, the Ethiopian Ministry of Health, or
          any clinical service.
        </p>

        <div className="mt-10 grid gap-8 md:grid-cols-2">
          <section className="plate p-5">
            <h2 className="font-[family-name:var(--font-display)] text-2xl">How answers are grounded</h2>
            <p className="mt-3 leading-7">
              Tena retrieves passages from the approved library, drafts a reply from those passages, and
              attaches citations. If the excerpts are not enough, it says the evidence is insufficient.
            </p>
          </section>
          <section className="plate p-5">
            <h2 className="font-[family-name:var(--font-display)] text-2xl">What it will not do</h2>
            <ul className="mt-3 list-disc space-y-2 pl-5 leading-6">
              <li>Diagnose a condition or interpret an individual case</li>
              <li>Recommend treatment or prescribe medication</li>
              <li>Tell you what clinical action to take for a particular person</li>
              <li>Replace professional medical judgment</li>
            </ul>
          </section>
        </div>

        <h2 className="mt-12 font-[family-name:var(--font-display)] text-2xl">Sources and licenses</h2>
        <div className="mt-4 divide-y divide-[var(--line)] border-y border-[var(--line)]">
          {APPROVED_CORPUS.map((document) => (
            <section key={document.slug} className="py-4">
              <h3 className="font-semibold leading-6">{document.title}</h3>
              <p className="mt-2 text-sm leading-6 text-[var(--muted)]">{document.attribution}</p>
              <p className="mt-2 text-sm">
                <a className="text-link" href={document.sourceUrl}>
                  Original source
                </a>
                {" · "}
                <a className="text-link" href={document.licenseUrl}>
                  {document.license}
                </a>
              </p>
            </section>
          ))}
        </div>
      </article>
    </AppShell>
  );
}
