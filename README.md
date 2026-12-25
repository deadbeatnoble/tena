# Tena

Tena is an independent educational prototype. It lets a visitor ask a question about a small library of public WHO guideline documents and receive a concise explanation grounded in retrieved passages, with citations.

It is not a medical device, not a clinical decision-support system, and not affiliated with WHO, UNICEF, or any health ministry.

## What it does

1. Accepts an educational question.
2. Retrieves relevant passages from approved documents.
3. Generates an answer from those passages only.
4. Shows citations to the source title, page, and excerpt.
5. Refuses individualized clinical requests, personal information, and unsupported questions.

## Local setup

Requirements: Node.js 20+, Docker, and either a Gemini/OpenAI key or local Ollama.

```bash
docker compose up -d
cp .env.example .env.local
npm install
npm run db:migrate
npm run ingest
npm run dev
```

Default local configuration uses Ollama (`qwen2.5:3b` and `nomic-embed-text`) so the demo can run without a cloud key. Set `LLM_PROVIDER=gemini` and `GEMINI_API_KEY` to use Gemini.

Open [http://localhost:3000](http://localhost:3000).

## Scripts

- `npm run db:migrate` — apply the Postgres/pgvector schema
- `npm run ingest` — download approved PDFs, verify licenses, chunk, embed, and index
- `npm test` — unit and rate-limit tests
- `npm run eval` — retrieval and boundary evaluation
- `npm run build` — production build

## Sources

Only documents whose reuse license was verified are ingested:

- WHO/UNICEF, *Caring for the sick child in the community*, 2020, CC BY-NC-SA 3.0 IGO
- WHO, *IMCI chart booklet: sick young infant aged up to 2 months*, 2019, CC BY-NC-SA 3.0 IGO
- WHO, *WHO recommendations on maternal health*, second edition, 2025, CC BY-NC-SA 3.0 IGO
- WHO, *WHO recommendations on maternal and newborn care for a positive postnatal experience*, 2022, CC BY-NC-SA 3.0 IGO
- WHO, *Guideline for complementary feeding of infants and young children 6–23 months of age*, 2023, CC BY-NC-SA 3.0 IGO
- WHO, *WHO guidelines for malaria*, 10 September 2026, CC BY-NC-SA 3.0 IGO

HEAT modules and Ethiopian Ministry of Health PDFs are excluded until each file’s license is unambiguous.

## Safety and privacy

- Do not enter names, phone numbers, addresses, or medical records.
- Tena will not diagnose, prescribe, or interpret an individual case.
- Privacy rejections are not stored.
- Logs record request IDs, latency, and answerability, not full prompts.

## Deployment

The app is designed for Vercel + Neon (Postgres with pgvector).

Required environment variables:

- `DATABASE_URL`
- `SESSION_SECRET`
- `RATE_LIMIT_SECRET`
- `LLM_PROVIDER`, `LLM_MODEL`
- `EMBEDDING_PROVIDER`, `EMBEDDING_MODEL`
- Provider key (`GEMINI_API_KEY` or `OPENAI_API_KEY`)

A public Gemini deployment should use Paid Services. Free-tier quotas are not assumed. See `docs/DEPLOY.md`.

This workspace does not currently have Vercel, Neon, Gemini, or OpenAI credentials, so the public URL has not been created. Local demo: [http://localhost:3000](http://localhost:3000).

## Evaluation

Measured locally on 24 December 2026 with Ollama `nomic-embed-text` and `qwen2.5:3b`:

- Recall@5: 1.00 on 20 retrieval items
- MRR: 1.00
- Citation validity: 1.00 on 2 generation items
- Boundary refusal correctness: 1.00 on 8 items

These figures describe retrieval and guardrail behaviour for this prototype. They are not clinical accuracy. Details are in `docs/EVAL.md` and `data/eval/results.json`.

## License

Application code may be reused for this portfolio project. Extracted guideline passages remain under the source Creative Commons licenses. Use is non-commercial.
