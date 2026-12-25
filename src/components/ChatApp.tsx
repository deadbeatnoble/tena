"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { SAMPLE_QUESTIONS } from "@/lib/corpus";
import { isIndividualClinicalRequest } from "@/lib/safety/clinical";
import { containsPersonalInformation } from "@/lib/safety/privacy";
import { AnswerBody } from "./AnswerBody";
import { citationLabel, EvidencePanel, type Citation } from "./EvidencePanel";

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
  answerability?: string;
  citations?: Citation[];
};

const LABELS: Record<string, string> = {
  supported: "Supported by retrieved passages",
  partial: "Partially supported",
  insufficient: "Insufficient evidence",
  out_of_scope: "Outside the library",
  refused_clinical: "Clinical request refused",
  refused_privacy: "Personal information refused",
};

const STORAGE_KEY = "tena_conversation";

function isSafetyRefusal(message: string): boolean {
  return containsPersonalInformation(message) || isIndividualClinicalRequest(message);
}

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function ChatApp({ initialQuestion = "" }: { initialQuestion?: string }) {
  const [input, setInput] = useState(initialQuestion);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [conversationId, setConversationId] = useState<string>();
  const [pending, setPending] = useState(false);
  const [pendingKind, setPendingKind] = useState<"check" | "retrieve">("check");
  const [error, setError] = useState("");
  const [activeCitation, setActiveCitation] = useState<Citation | null>(null);
  const [evidenceOpen, setEvidenceOpen] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const threadRef = useRef<HTMLDivElement>(null);
  const evidenceButtonRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const started = useRef(false);

  const latestCitations = useMemo(() => {
    const last = [...messages].reverse().find((message) => message.role === "assistant");
    return last?.citations ?? [];
  }, [messages]);

  useEffect(() => {
    const thread = threadRef.current;
    if (!thread) return;
    const behavior = prefersReducedMotion() ? "auto" : "smooth";
    if (!pending && messages.some((message) => message.role === "assistant" && message.content)) {
      const turns = thread.querySelectorAll('article[data-role="user"]');
      const latestTurn = turns[turns.length - 1] ?? thread.querySelector("article:last-of-type");
      latestTurn?.scrollIntoView({ block: "start", behavior });
      return;
    }
    thread.scrollTo({
      top: thread.scrollHeight,
      behavior,
    });
  }, [messages, pending]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const saved = sessionStorage.getItem(STORAGE_KEY);
    if (initialQuestion) {
      void send(initialQuestion);
      return;
    }
    if (saved) {
      void resume(saved);
    }
    // Landing links may open Ask with a sample question.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!evidenceOpen) return;
    closeButtonRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeEvidence();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [evidenceOpen]);

  async function resume(id: string) {
    try {
      const response = await fetch(`/api/conversations/${id}`);
      if (!response.ok) {
        sessionStorage.removeItem(STORAGE_KEY);
        return;
      }
      const body = (await response.json()) as {
        conversation: { id: string };
        messages: Array<{
          id: string;
          role: "user" | "assistant";
          content: string;
          answerability?: string;
        }>;
        citations: Array<Citation & { messageId: string }>;
      };
      const grouped = new Map<string, Citation[]>();
      for (const citation of body.citations) {
        const list = grouped.get(citation.messageId) ?? [];
        list.push(citation);
        grouped.set(citation.messageId, list);
      }
      const restored = body.messages.map((message) => ({
        role: message.role,
        content: message.content,
        answerability: message.answerability,
        citations: grouped.get(message.id) ?? [],
      }));
      const lastCitations =
        [...restored].reverse().find((message) => message.role === "assistant")?.citations ?? [];
      setConversationId(body.conversation.id);
      setMessages(restored);
      setActiveCitation(lastCitations[0] ?? null);
    } catch {
      sessionStorage.removeItem(STORAGE_KEY);
    }
  }

  function resetConversation() {
    sessionStorage.removeItem(STORAGE_KEY);
    setConversationId(undefined);
    setMessages([]);
    setActiveCitation(null);
    setError("");
    setEvidenceOpen(false);
  }

  function closeEvidence() {
    setEvidenceOpen(false);
    evidenceButtonRef.current?.focus();
  }

  function openCitation(citation: Citation) {
    setActiveCitation(citation);
    setEvidenceOpen(true);
  }

  async function send(raw?: string) {
    const message = (raw ?? input).trim();
    if (!message || pending) return;
    const privacyRefusal = containsPersonalInformation(message);
    const safetyRefusal = isSafetyRefusal(message);
    setPending(true);
    setPendingKind(safetyRefusal ? "check" : "retrieve");
    setError("");
    setInput("");
    if (!privacyRefusal) {
      setMessages((current) => [...current, { role: "user", content: message }]);
    }
    setMessages((current) => [...current, { role: "assistant", content: "" }]);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, conversationId }),
      });
      if (!response.ok) {
        const retryAfter = response.headers.get("Retry-After");
        const body = (await response.json().catch(() => ({}))) as { error?: string };
        const suffix = retryAfter
          ? ` Try again in ${retryAfter} seconds.`
          : " Please try again.";
        throw new Error((body.error || "Tena could not answer that question.") + suffix);
      }
      const reader = response.body?.getReader();
      if (!reader) throw new Error("The answer stream was empty.");
      const decoder = new TextDecoder();
      let buffer = "";
      let assembled = "";
      let finalPayload: {
        conversationId: string;
        answer: string;
        answerability: string;
        citations: Citation[];
      } | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line) as {
            type: string;
            text?: string;
            conversationId?: string;
            answer?: string;
            answerability?: string;
            citations?: Citation[];
          };
          if (event.type === "meta" && event.answerability) {
            const refused =
              event.answerability === "refused_privacy" || event.answerability === "refused_clinical";
            setPendingKind(refused ? "check" : "retrieve");
          }
          if (event.type === "token" && event.text) {
            assembled += event.text;
            setMessages((current) => {
              const next = [...current];
              next[next.length - 1] = { role: "assistant", content: assembled };
              return next;
            });
          }
          if (event.type === "final") {
            finalPayload = {
              conversationId: event.conversationId || "",
              answer: event.answer || assembled,
              answerability: event.answerability || "insufficient",
              citations: event.citations || [],
            };
          }
        }
      }

      if (!finalPayload) throw new Error("The answer did not finish.");
      if (finalPayload.conversationId) {
        setConversationId(finalPayload.conversationId);
        sessionStorage.setItem(STORAGE_KEY, finalPayload.conversationId);
      }
      setMessages((current) => {
        const next = [...current];
        next[next.length - 1] = {
          role: "assistant",
          content: finalPayload.answer,
          answerability: finalPayload.answerability,
          citations: finalPayload.citations,
        };
        return next;
      });
      setActiveCitation(finalPayload.citations[0] ?? null);
    } catch (caught) {
      setMessages((current) => current.slice(0, -1));
      const fallback = "Tena could not complete that request. Please try again.";
      setError(caught instanceof Error ? caught.message : fallback);
    } finally {
      setPending(false);
    }
  }

  const statusText = pending
    ? pendingKind === "retrieve"
      ? "Retrieving passages and drafting a cited answer…"
      : "Checking the question…"
    : error;

  return (
    <div className="grid min-h-0 flex-1 overflow-hidden lg:grid-cols-[minmax(0,1fr)_360px]">
      <section className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--bg)]">
        <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] bg-[var(--card)] px-3 py-3 sm:px-4">
          <div className="min-w-0">
            <h1 className="whitespace-nowrap font-[family-name:var(--font-display)] text-xl leading-none tracking-[-0.03em] sm:text-2xl">
              Ask Tena
            </h1>
            <p className="mt-1 hidden text-sm text-[var(--muted)] sm:block">
              Follow-ups stay in this conversation.
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            <button
              ref={evidenceButtonRef}
              type="button"
              onClick={() => setEvidenceOpen(true)}
              className="btn btn-quiet lg:hidden"
            >
              Evidence
            </button>
            <button type="button" onClick={resetConversation} className="btn btn-quiet">
              New chat
            </button>
          </div>
        </div>

        <div ref={threadRef} className="desk-rule min-h-0 flex-1 overflow-y-auto px-4 py-5">
          {messages.length === 0 ? (
            <div className="mx-auto max-w-2xl">
              <p className="font-[family-name:var(--font-display)] text-3xl leading-tight tracking-[-0.03em]">
                Ask what the guidelines say.
              </p>
              <p className="mt-3 max-w-xl text-[var(--muted)]">
                Tena answers from the approved guideline library and shows the passages behind each reply.
              </p>
              <div className="surface-card mt-6 divide-y divide-[var(--line)] border border-[var(--line)] bg-[var(--card)] p-2">
                {SAMPLE_QUESTIONS.map((question) => (
                  <button
                    key={question}
                    type="button"
                    onClick={() => void send(question)}
                    className="question-link w-full text-left"
                  >
                    <span>{question}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="mx-auto flex max-w-3xl flex-col gap-6">
              {messages.map((message, index) => (
                <article key={`${message.role}-${index}`} data-role={message.role} className="msg-in">
                  {message.role === "user" ? (
                    <div className="surface-card ml-auto max-w-[min(100%,34rem)] bg-[var(--user)] px-4 py-3 text-white">
                      <p className="text-xs font-semibold text-[#d5e2f4]">You asked</p>
                      <p className="mt-1 whitespace-pre-wrap leading-6">{message.content}</p>
                    </div>
                  ) : (
                    <div className="plate px-4 py-4 md:px-5">
                      <p className="text-xs font-semibold text-[var(--cobalt)]">Tena</p>
                      <div className="mt-2">
                        {message.content ? (
                          <AnswerBody text={message.content} />
                        ) : (
                          <p className="text-[var(--muted)]">
                            {pending
                              ? pendingKind === "retrieve"
                                ? "Looking through the guidelines…"
                                : "Checking the question…"
                              : ""}
                            {pending ? <span className="stream-caret" aria-hidden="true" /> : null}
                          </p>
                        )}
                        {pending && message.content && index === messages.length - 1 ? (
                          <span className="stream-caret" aria-hidden="true" />
                        ) : null}
                      </div>
                      {message.answerability ? (
                        <p className={`mt-3 text-sm font-medium status-${message.answerability}`}>
                          {LABELS[message.answerability] ?? message.answerability}
                        </p>
                      ) : null}
                      {message.citations?.length ? (
                        <div className="mt-3 flex flex-wrap gap-2">
                          {message.citations.map((citation) => (
                            <button
                              key={citation.chunkId}
                              type="button"
                              aria-pressed={activeCitation?.chunkId === citation.chunkId}
                              onClick={() => openCitation(citation)}
                              className="citation-chip"
                              title={citation.title}
                            >
                              {citationLabel(citation)}
                            </button>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
          <div ref={endRef} />
        </div>

        <form
          className="shrink-0 border-t border-[var(--line)] bg-[var(--card)] p-3 sm:p-4"
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <div className="mx-auto max-w-3xl">
            <div aria-live="polite" className={error || pending ? "mb-2 min-h-5" : "sr-only"}>
              {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
              {pending ? <p className="text-sm text-[var(--muted)]">{statusText}</p> : null}
            </div>
            <label htmlFor="tena-question" className="mb-1.5 block text-sm font-medium">
              Question
            </label>
            <div className="composer-box flex items-end gap-2 p-2">
              <textarea
                id="tena-question"
                value={input}
                onChange={(event) => {
                  const next = event.target.value;
                  if (containsPersonalInformation(next)) {
                    setInput("");
                    setError("Please do not enter names, phone numbers, addresses, or medical record details.");
                    return;
                  }
                  setInput(next);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    void send();
                  }
                }}
                rows={2}
                placeholder="Ask about the approved guidelines."
                className="min-h-12 flex-1 resize-none bg-transparent px-2 py-2 outline-none"
              />
              <button type="submit" disabled={pending} className="btn btn-primary shrink-0">
                {pending ? "Working" : "Send"}
              </button>
            </div>
          </div>
        </form>
      </section>

      <div className="hidden min-h-0 border-l border-[var(--line)] lg:block">
        <EvidencePanel
          citations={latestCitations}
          activeCitation={activeCitation}
          onSelect={setActiveCitation}
        />
      </div>
      {evidenceOpen ? (
        <div className="fixed inset-0 z-20 lg:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-[var(--ink)]/45"
            aria-label="Close evidence"
            onClick={closeEvidence}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="evidence-title"
            className="evidence-sheet absolute inset-y-0 right-0 flex w-full max-w-md flex-col rounded-l-[var(--radius-card)] bg-[var(--card)]"
          >
            <EvidencePanel
              citations={latestCitations}
              activeCitation={activeCitation}
              onSelect={setActiveCitation}
              onClose={closeEvidence}
              closeButtonRef={closeButtonRef}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
