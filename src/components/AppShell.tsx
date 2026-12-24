import Link from "next/link";
import { Logo, Wordmark } from "./Logo";

const links = [
  { href: "/", label: "Home" },
  { href: "/library", label: "Library" },
  { href: "/about", label: "About" },
];

export function AppShell({
  children,
  current,
  fill = false,
  snapHome = false,
}: {
  children: React.ReactNode;
  current: string;
  fill?: boolean;
  snapHome?: boolean;
}) {
  const askActive = current === "/ask" || current.startsWith("/ask");

  return (
    <div
      className={`flex w-full flex-col ${fill ? "h-dvh overflow-hidden" : "min-h-dvh"} ${
        snapHome ? "home-snap" : ""
      }`}
    >
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="header-read sticky top-0 z-30 border-b border-[var(--line)] bg-[rgb(231_238_246_/_0.92)]">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-3 md:px-6">
          <Link
            href="/"
            className="brand-link flex min-w-0 items-center gap-3 px-1 py-1 text-[var(--cobalt)]"
            aria-label="Tena home"
          >
            <Logo className="h-8 w-8 shrink-0" />
            <Wordmark className="text-[1.7rem] leading-none" />
          </Link>
          <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
            {links.map((link) => {
              const active = current === link.href || (link.href !== "/" && current.startsWith(link.href));
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={active ? "page" : undefined}
                  className={`nav-link inline-flex min-h-11 items-center px-3 text-sm ${
                    active
                      ? "bg-[var(--selected)] text-[var(--cobalt-deep)]"
                      : "text-[var(--muted)] hover:bg-[var(--wash)] hover:text-[var(--ink)]"
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
            <Link
              href="/ask"
              aria-current={askActive ? "page" : undefined}
              className="btn btn-primary ml-2"
            >
              Ask a question
            </Link>
          </nav>
          <Link
            href="/ask"
            aria-current={askActive ? "page" : undefined}
            className="btn btn-primary md:hidden"
          >
            Ask a question
          </Link>
        </div>
        <nav
          aria-label="Primary mobile"
          className="grid grid-cols-3 gap-1 border-t border-[var(--line)] px-2 py-1.5 md:hidden"
        >
          {links.map((link) => {
            const active = current === link.href || (link.href !== "/" && current.startsWith(link.href));
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? "page" : undefined}
                className={`nav-link inline-flex min-h-11 items-center justify-center text-sm ${
                  active
                    ? "bg-[var(--selected)] text-[var(--cobalt-deep)]"
                    : "text-[var(--muted)] hover:bg-[var(--wash)] hover:text-[var(--ink)]"
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>
      </header>
      <main id="main" className={`min-w-0 ${fill ? "flex min-h-0 flex-1 flex-col" : "flex-1"}`}>
        {children}
      </main>
    </div>
  );
}
