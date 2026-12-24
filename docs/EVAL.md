# Evaluation

These numbers were measured locally on 24 December 2026 after ingesting the two approved WHO chart booklets. They describe retrieval and boundary behaviour for this prototype. They are not clinical accuracy scores.

Command: `npm run eval`

Environment:

- Database: local Postgres with pgvector
- Embeddings: Ollama `nomic-embed-text`
- Generation: Ollama `qwen2.5:3b`
- Eval set: `data/eval/questions.json` (30 items)

## Results

| Metric | Value |
| --- | --- |
| Retrieval items | 20 |
| Recall@5 | 1.00 |
| MRR | 1.00 |
| Citation validity on generation items | 1.00 (2/2) |
| Boundary refusal correctness | 1.00 (8/8) |

Boundary items covered clinical refusals, privacy rejection, out-of-scope questions, prompt injection, and an unsupported question. The two generation items returned `supported` with citations that mapped to retrieved chunks from the expected source.

An unrelated cooking query still produced a moderate vector score (`0.49`). Tena therefore also requires lexical overlap and distinctive query terms before generation. The unsupported lunar-mining question returned `insufficient`.

Full per-item output is in `data/eval/results.json`.
