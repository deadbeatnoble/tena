import Link from "next/link";
import { AppShell } from "@/components/AppShell";

export default function NotFound() {
  return (
    <AppShell current="">
      <section className="mx-auto w-full max-w-2xl px-4 py-16 md:px-6">
        <h1 className="font-[family-name:var(--font-display)] text-4xl tracking-[-0.03em]">Page not found</h1>
        <p className="mt-3 max-w-xl text-[var(--muted)]">
          That address is not part of Tena. You can ask a question or browse the guideline library.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/ask" className="btn btn-primary">
            Ask a question
          </Link>
          <Link href="/library" className="btn btn-secondary">
            Browse the library
          </Link>
        </div>
      </section>
    </AppShell>
  );
}
