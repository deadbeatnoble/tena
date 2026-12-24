# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

People who need to check what published WHO child-health chart booklets say: students, educators, and other readers using Tena for educational lookup. They are not using Tena to diagnose, treat, or decide care for a person. (Audience inferred from the product brief, safety docs, and current routes.)

## Product Purpose

Tena answers educational questions from a small library of license-cleared WHO chart booklets and keeps grounded replies tied to the supporting passages. Success is a readable answer whose citations open the actual source excerpt, page, issuer, and license.

## Positioning

Tena is a cited guideline reader, not a general chatbot and not a clinical decision tool. Neighboring products can generate health text; Tena’s distinguishing mechanism is retrieval from two approved chart booklets plus visible passage-level evidence.

## Operating Context

Readers move among Home, Ask, Library, source pages, and About. Ask is a conversation: a question is sent, passages are retrieved, an answer streams, and citations open an evidence panel. Follow-up questions stay in the same conversation. Source pages show stored excerpts without rewriting them.

## Capabilities and Constraints

- Educational RAG over two approved WHO chart booklets, both CC BY-NC-SA 3.0 IGO.
- Streaming chat, conversation resume, citation objects, evidence panel, library, and source excerpts.
- Refuses personal health information, individual clinical requests, and out-of-scope questions.
- Rate limiting, PHI clearing, and source licensing must remain intact.
- Must not claim clinical validation, regulatory approval, WHO/UNICEF endorsement, or production clinical use.
- Must not use WHO or UNICEF logos.
- Frontend redesign must preserve RAG, prompts, APIs, streaming, citation associations, and safety behavior.
- Genuine educational-use, privacy, and licensing notices stay. Prototype/demo/student-project language should not dominate the product UI.

## Brand Commitments

Product name: Tena. Independent; not affiliated with WHO, UNICEF, the Ethiopian Ministry of Health, or any clinical service. No sparkles, medical crosses, stethoscopes, leaf marks, emoji logos, or arbitrary gradient marks.

## Evidence on Hand

- Approved corpus metadata in `src/lib/corpus.ts` and the live `/api/sources` records.
- Stored chart excerpts, including community booklet page 7 danger-sign text.
- Sample questions in `src/lib/corpus.ts`.
- No testimonials, clinical accuracy claims, or partnership marks.

## Product Principles

- Show the passage, not just the answer.
- Keep educational and privacy limits visible without sounding like a lab notebook.
- Prefer the source’s wording over a smoother paraphrase.
- Make Ask the primary task; Library and About support it.

## Accessibility & Inclusion

Keyboard use, visible focus, 44px targets, and reduced-motion support are required by the current interface. No additional formal standard was confirmed.
