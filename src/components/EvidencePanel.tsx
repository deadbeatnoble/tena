"use client";

import Link from "next/link";
import type { RefObject } from "react";
import { splitExcerpt } from "@/lib/excerpt";

export type Citation = {
  chunkId: string;
  title: string;
  issuer: string;
  year: number;
  page: string;
  excerpt: string;
  sourceUrl: string;
  license: string;
  slug: string;
};

export function citationLabel(citation: Citation): string {
  if (citation.slug.includes("young-infant")) return `Young-infant chart · p.${citation.page}`;
  if (citation.slug.includes("community")) return `Community chart · p.${citation.page}`;
  return `${citation.title.slice(0, 32)} · p.${citation.page}`;
}

export function EvidencePanel({
  citations,
  activeCitation,
  onSelect,
  onClose,
  closeButtonRef,
}: {
  citations: Citation[];
  activeCitation: Citation | null;
  onSelect: (citation: Citation) => void;
  onClose?: () => void;
  closeButtonRef?: RefObject<HTMLButtonElement | null>;
}) {
  return (
    <aside className="flex h-full min-h-0 flex-col bg-[var(--bg-elevated)]">
      <div className="flex items-start justify-between gap-3 border-b border-[var(--line)] px-4 py-4">
        <div>
          <h2 id="evidence-title" className="font-[family-name:var(--font-display)] text-xl tracking-[-0.03em]">
            Evidence
          </h2>
          <p className="mt-1 text-sm text-[var(--muted)]">The passage behind the selected citation.</p>
        </div>
        {onClose ? (
          <button
            ref={closeButtonRef}
            type="button"
            className="btn btn-quiet lg:hidden"
            onClick={onClose}
          >
            Close
          </button>
        ) : null}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {citations.length === 0 ? (
          <p className="text-sm leading-6 text-[var(--muted)]">
            Citations appear here after a grounded answer.
          </p>
        ) : (
          <div className="space-y-2">
            {citations.map((citation) => {
              const selected = activeCitation?.chunkId === citation.chunkId;
              return (
                <button
                  key={citation.chunkId}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onSelect(citation)}
                  className={`surface-card block w-full border p-3 text-left transition-colors duration-150 ${
                    selected
                      ? "border-[var(--saffron)] bg-[var(--saffron-soft)]"
                      : "border-[var(--line)] bg-[var(--card)] hover:bg-[var(--wash)]"
                  }`}
                >
                  <div className="text-sm font-semibold leading-5">{citationLabel(citation)}</div>
                  <div className="mt-1 text-xs text-[var(--muted)]">
                    {citation.issuer} · {citation.year}
                  </div>
                  <p className="mt-2 line-clamp-3 text-xs leading-5 text-[var(--ink)]">{citation.excerpt}</p>
                </button>
              );
            })}
          </div>
        )}
        {activeCitation ? (
          <div className="surface-card mt-4 border border-[var(--line)] bg-[var(--card)] p-4">
            <p className="text-xs font-semibold text-[var(--cobalt)]">{citationLabel(activeCitation)}</p>
            <p className="mt-1 text-sm leading-6">{activeCitation.title}</p>
            <div className="excerpt-stack mt-3 font-[family-name:var(--font-display)] text-[1.02rem] leading-7">
              {splitExcerpt(activeCitation.excerpt).map((part, index) => (
                <p key={`${activeCitation.chunkId}-${index}`}>{part}</p>
              ))}
            </div>
            <p className="mt-3 text-xs leading-5 text-[var(--muted)]">{activeCitation.license}</p>
            <div className="mt-3 flex flex-wrap gap-3 text-sm">
              <Link
                className="text-link"
                href={`/library/${activeCitation.slug}`}
              >
                Open in library
              </Link>
              <a
                className="text-link"
                href={activeCitation.sourceUrl}
                target="_blank"
                rel="noreferrer"
              >
                Original source
              </a>
            </div>
          </div>
        ) : null}
      </div>
    </aside>
  );
}
