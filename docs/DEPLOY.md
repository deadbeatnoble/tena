# Deployment

## Architecture

- Next.js on Vercel
- Neon Postgres with pgvector
- Configurable model provider (`gemini`, `openai`, or local `ollama`)

Ollama is for local development only. Vercel cannot run it.

## Current deploy status

A public Vercel deployment was not created in this workspace because:

- the Vercel CLI is logged out
- no Neon `DATABASE_URL` is configured
- no Gemini or OpenAI API key is configured
- Ollama cannot run on Vercel

After those credentials exist, follow the steps below. A public Gemini deployment should use Paid Services.

## Steps

1. Create a Neon database and enable `vector`.
2. Set the environment variables from `.env.example`.
3. Run `npm run db:migrate` and `npm run ingest` against that database.
4. Deploy the Next.js app to Vercel.
5. Confirm `/api/health` returns `ok`.

## Provider notes

- Verify the configured model exists in the provider console before a public launch.
- A Gemini client available to users in the EEA, Switzerland, or the UK must use Paid Services.
- Handle 429 and timeout responses; the chat API already returns those states.

## Costs

- Vercel Hobby: $0 within Hobby limits
- Neon Free: $0 for this small corpus, with possible cold starts
- Model API: depends on the provider and whether billing is enabled
