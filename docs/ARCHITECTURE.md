# AI Project Intelligence & Risk Advisor - Architecture (Milestones 1–4)

## 1. Goal
Turn project artifacts into a searchable, per-project knowledge base and use it to support grounded project analysis.

## 2. System overview

```
 Upload (web UI / API / CLI)
        |
        v
 +--------------+   +-----------+   +-----------+   +-------------+
 |  Ingestion   |-->|  Chunker  |-->| Embedder  |-->| Chroma store|
 | parsers.py   |   | chunker.py|   |embedder.py|   | (1 collection|
 | loader.py    |   +-----------+   +-----------+   |  per project)|
 +--------------+                                    +------+------+
   -> Document                                              |
                                          retrieve(query,k) |
                                                            v
              Milestone 2: Scope agent | Risk agent | Blocker agent
              Milestone 3: Doc generator | Health score | Chat
              Milestone 4: Full analysis -> saved snapshot -> dashboard
```

## 3. Data models (app/models.py)

| Model | Fields | Notes |
|---|---|---|
| Section | text, page, kind (`text`/`table`/`row`) | Smallest logical unit from a parser |
| Document | doc_id, filename, source_type, sections, metadata | `doc_id` = SHA-1 of file bytes (12 chars) |
| Chunk | chunk_id, doc_id, filename, source_type, index, text, page_start, page_end | `chunk_id` = `<doc_id>_<index>` |
| IngestResult | doc_id, filename, source_type, chunks_indexed, word_count, warnings | API/CLI response |

Chunk metadata stored in the vector DB: `doc_id, filename, source_type, chunk_index, page_start, page_end`.
This lets agents cite their sources.

## 4. Ingestion design

| Type | Library | Handling |
|---|---|---|
| PDF | pdfplumber | One section per page (page number kept); pages without text produce a warning; fully scanned PDF is rejected (no OCR yet) |
| DOCX | python-docx | Body walked in order so tables stay beside their intro text; headings kept as `## Heading`; tables become `a \| b \| c` rows |
| CSV | pandas | Each row becomes `Column: value \| Column: value`; blank cells remain visible as `(blank)`; UTF-8 then Latin-1 |
| TXT/MD | stdlib | UTF-8, UTF-16, Latin-1 fallbacks |

Validation: extension allow-list, configurable upload limit (20 MB by default, enforced while streaming), empty-file check, parse errors surfaced as `IngestionError` (HTTP 422).
Oversized uploads return HTTP 413 and the partial file is removed. Uploaded files are saved under random names, never the client filename.

## 5. RAG design

| Decision | Choice | Reason |
|---|---|---|
| Chunk size | Hybrid up to 96 body words plus up to 16 overlap, CSV up to 72 without overlap | Fits one idea per chunk; overlap prevents cutting a sentence's context |
| Chunk boundaries | Paragraph-aware; CSV rows never split | Rows lose meaning if cut |
| Embedding model | `all-MiniLM-L6-v2` (local, 384-d) | Free, offline after first download, good enough for English project docs |
| Fallback embedder | Hash embedder (`EMBEDDING_BACKEND=hash`) | Offline tests only |
| Vector store | ChromaDB persistent, cosine | Zero setup; swap-able behind `VectorStore` |
| Isolation | One collection per project id | Projects never see each other's data |
| Re-upload | Same bytes -> same doc_id -> old chunks replaced | Idempotent, no duplicates |
| Retrieval | Full or hybrid for agents, cosine similarity for direct search | Preserve file coverage and exact terms |

Uploading changed content under an existing filename removes that filename's older indexed versions. Retrieval also removes duplicate hits with the same filename and text after whitespace is collapsed.

## 6. API (app/main.py)

| Method | Path | Purpose |
|---|---|---|
| GET | `/projects/{id}/dashboard` | Read saved analysis, health, timestamp, model and changes without generation |
| POST | `/projects/{id}/insights/refresh` | Run agents sequentially and publish a new snapshot |
| GET | `/health` | Service health check |
| POST | `/projects/{id}/documents` | Upload and index a file |
| GET | `/projects/{id}/documents` | List indexed documents |
| DELETE | `/projects/{id}/documents/{doc_id}` | Remove a document |
| POST | `/projects/{id}/query` | `{query, k}` -> top-k chunks with metadata and score |
| POST | `/projects/{id}/analyze` | Run all agents or one selected agent |
| POST | `/projects/{id}/documentation` | Generate grounded user stories, risk register and action items |
| POST | `/projects/{id}/health-score` | Reuse current analysis, run agents on missing or stale data |
| POST | `/projects/{id}/ask` | Answer a project question with checked source citations |
| GET | `/settings/llm` | Read active LLM settings and masked key status |
| PUT | `/settings/llm` | Update LLM provider, key, or model |

Project IDs contain 1–50 letters, digits, underscores, or hyphens. The web UI is served from `app/static/`.
The LLM settings endpoints require `X-Admin-Token` when `ADMIN_TOKEN` is configured; otherwise they allow loopback clients (`127.0.0.1`, `::1`) and the Starlette test client. Other API routes do not have authentication.

## 7. Agent roles (Milestone 2)

| Agent | Input | Output (Pydantic schema) | Typical retrieval queries |
|---|---|---|---|
| Scope & Deliverable | KB | goals, milestones(name,date), deliverables, responsibilities(person,role) | "project goal", "milestone due date", "who is responsible" |
| Risk & Forecast | KB + scope output | risks(description, category, severity, evidence, source) | "delay", "dependency", "pending approval", "deadline" |
| Blocker & Action Item | KB (notes, updates) | actions(task, owner, due, status), blockers, pending_decisions | "blocked", "action items", "decision pending", "TBD" |

Shared rules for every agent: use only retrieved context; every item carries an `evidence` quote and `source`;
return "not found" rather than guess; validate JSON against the schema and retry once.

## 8. Known limitations
- No OCR for scanned PDFs.
- English-only embedding model.
- Word-count chunking can exceed the embedding token window.
- Project document, query, and analysis routes do not have authentication; protect them before shared deployment.

## 9. Milestone 2 implementation notes
- `app/agents/llm.py`: `LLMClient` interface with Groq (default, JSON mode, temperature 0) and Gemini implementations, both retrying on rate limits; pick with `LLM_PROVIDER`. Agents depend on the interface, so tests use a scripted fake.
- `app/agents/base.py`: retrieve with several targeted queries, de-duplicate chunks, label each block with its filename and chunk, ask for JSON, validate with Pydantic, retry once on invalid output.
- Evidence check is deterministic code, not another LLM call: an item is `verified` only if its quote appears (ignoring case and spacing) in a retrieved chunk of the named source. The model's own `verified` value is ignored.
- Risk agent receives today's date (to judge overdue work) and the scope agent's milestones and responsibilities.
- `scripts/validate_agents.py` scores output against `sample_docs/ground_truth.json` (recall, extra items, unverified evidence).

## 10. Milestone 3 implementation notes
- `DocumentationAgent` uses the shared retrieval and JSON validation loop. Drafts contain user stories, risk-register entries, and action items. A quote is verified only against the named source file. Drafted fields are suggestions. Owners and dates require source support.
- The health scorer uses only `verified` findings. Scope clarity awards 25 points for each of four populated scope sections. Timeline risk starts at 100 and subtracts 30/15/5 for each high/medium/low risk. Blockers start at 100 and subtract 25 per blocker and 10 per pending decision. Each dimension is clamped to 0–100; the general score is their rounded mean. With no verified scope evidence it reports insufficient evidence instead of a score. This is a heuristic, not a forecast.
- An optional `industry` query parameter selects a general, software, education, healthcare, finance or commerce planning profile. `auto` detects a profile from verified findings. Each profile weights the three dimensions and supplies internal planning targets. The API returns weighted score, target, dimension gaps and evidence drivers so the web dashboard can explain the calculation. These targets are authored heuristics, not measured industry peer benchmarks.
- The assistant retrieves chunks for the current question and recent user context, then asks the LLM for JSON with source quotes. Code accepts a citation only when that exact source file contains the quote in a retrieved chunk. If any citation fails verification, the assistant declines to assert an answer. Conversation history can clarify a question but is never treated as evidence.
- Offline scripted-LLM tests exercise retrieval and citations over the sample PDF, DOCX, TXT and CSV files. Live-model accuracy and relevance for Milestone 3 remain unmeasured.

The primary Groq model is `openai/gpt-oss-120b`. Select the backup `openai/gpt-oss-20b` manually. Scores from different models are not comparable.

## 11. Milestone 4 dashboard

Successful full runs save a snapshot beside Chroma. Health reuses it while current. Individual Agents page requests remain in browser session storage. Dashboard reads compare saved document IDs and filenames against the index. Upload, replacement and deletion update search immediately without calling the model. The dashboard marks older evidence as stale until an explicit full run succeeds. **Update insights** runs scope, risk and blocker in order with an optional delay. A temporary file and atomic replacement preserve the previous result on provider failure.

See [technical documentation](TECHNICAL_DOCUMENTATION.md) for the persistence format, [test plan](TEST_PLAN.md) for coverage and [demo script](DEMO_SCRIPT.md) for the walkthrough.

## Quality pass

`QUERY_VERSION=legacy` retains max-similarity selection and original indexing. Hybrid indexing prefixes embeddings with filename, inferred type and available page. Chroma retains the original evidence and version metadata. The agent receives a compact task header per chunk with visible blanks. An upload warning surfaces older metadata. Use the [reindex instructions](../README.md#retrieval-and-answer-quality) to rebuild from originals.

Small projects bypass vector queries. For large projects each [versioned query](PROMPTS.md) contributes a cosine list and optional BM25 list. Reciprocal rank fusion sums 1/(60 + rank). A lexical tie-breaker preserves distinctions below the cutoff. Reserve the highest-ranked passage per file, shortening excerpts if necessary. MMR discounts maximum token-set overlap by 0.35, then adds a neighboring passage if it fits. Coverage and omissions travel with the context. Header and task fact overhead are additional to the body budget. Reading all chunks for lexical scoring trades memory for coverage.

`GET /projects/{id}/analysis-plan` previews optional exhaustive analysis. It never invokes generation. Only a POST with matching `confirmed_calls` runs the windows. Each agent processes each window sequentially. Code merges results using the same evidence and duplicate checks. Window-local absence notes can disagree. A changed window count requires reconfirmation. The normal portal uses one full request with `partial=true` and keeps successful sections on failure. Only complete runs replace the server snapshot.

The [prompt reference](PROMPTS.md) documents classification, field validation and suggestion flags. Saved evidence is checked against indexed chunks before reuse. No response cache is active. The fixed Groq seed and temperature aid comparison but cannot guarantee identical model output.
