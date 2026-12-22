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
| CSV | stdlib `csv` | Each row becomes `Column: value \| Column: value`; blank cells remain visible as `(blank)`; delimiter detected; uneven rows produce a warning; decoded like TXT |
| TXT/MD | stdlib | UTF-16 only with a byte-order mark, then UTF-8, Windows-1252, Latin-1 |

Validation: extension allow-list, configurable upload limit (20 MB by default, enforced while streaming), empty-file check, parse errors surfaced as `IngestionError` (HTTP 422).
Oversized uploads return HTTP 413 and the partial file is removed. Uploaded files are saved under random names, never the client filename.

## 5. RAG design

| Decision | Choice | Reason |
|---|---|---|
| Chunk size | 120 words, 20-word overlap | Mostly fits the 256-token limit of the embedding model; overlap prevents cutting a sentence's context |
| Chunk boundaries | Paragraph-aware; CSV rows never split | Rows lose meaning if cut |
| Embedding model | `all-MiniLM-L6-v2` (local, 384-d) | Free, offline after first download, good enough for English project docs |
| Fallback embedder | Hash embedder (`EMBEDDING_BACKEND=hash`) | Offline tests only |
| Vector store | ChromaDB persistent, cosine | Zero setup; swap-able behind `VectorStore` |
| Isolation | One collection per project id | Projects never see each other's data |
| Re-upload | Same bytes -> same doc_id -> old chunks replaced | Idempotent, no duplicates |
| Retrieval | Top-k cosine similarity, score = 1 - distance | Simple baseline; reranking can come later |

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
| POST | `/projects/{id}/health-score` | Run agents and compute a deterministic health heuristic |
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
- Large projects are read in up to `AGENT_MAX_BATCHES` calls per agent and report their coverage. `task_rows.py` finds blocked, unowned and overdue CSV rows in code.
- Evidence check is deterministic code, not another LLM call: an item is `verified` only if its quote appears (ignoring case and spacing) in a retrieved chunk of the named source. The model's own `verified` value is ignored.
- Risk agent receives today's date (to judge overdue work) and the scope agent's milestones and responsibilities.
- `scripts/validate_agents.py` scores output against `sample_docs/ground_truth.json` (recall, extra items, unverified evidence).

## 10. Milestone 3 implementation notes
- `DocumentationAgent` uses the shared retrieval and JSON validation loop. Drafts contain user stories, risk-register entries, and action items. A quote is verified only against the named source file. Unsupported details are left empty or recorded in `not_found`.
- The health scorer uses only `verified` findings. Scope clarity awards 25 points for each of four populated scope sections. Timeline and blocker health each combine two parts. The task list gives up to 70 points: the share of dated open tasks that are not overdue, or of open tasks that are not blocked. Verified findings beyond the task list decide the other 30: each one removes a percentage of the points still left (high, medium and low risks 15, 8 and 3%; blockers 15%; pending decisions 5%). A finding that names a task already counted, or gives a total of them, is not counted again. Without a task list that has a status column, findings decide all 100 points. The split and percentages are authored heuristics. The general score is the rounded mean of the three. The dashboard scores a saved analysis with the task rows saved beside it. Scope and technical risks are not scored. A dimension without usable evidence has no score, and then neither does the project. This is a heuristic, not a forecast.
- `open_tasks` lists open task-list rows with their problems (blocked, overdue, due within 14 days, no owner). The Health heat map groups them by workstream or owner. No model call is involved.
- `measures` holds up to five supporting percentages, counted in code from the task list and the verified findings. They appear on the radar for context and never change the score. Measures without data are left out.
- Every dimension has the same weight and an internal planning target of 75. The target is an authored heuristic, not an industry benchmark.
- The assistant retrieves chunks for the current question and recent user context, then asks the LLM for a list of claims with their own source quotes. Code keeps a claim only when the named file contains its quote and its numbers, dates and recognised names appear in the quote. If none remain, the assistant declines to assert an answer. Conversation history can clarify a question but is never treated as evidence.
- Offline scripted-LLM tests exercise retrieval and citations over the sample PDF, DOCX, TXT and CSV files. Live-model accuracy and relevance for Milestone 3 remain unmeasured.

The primary Groq model is `openai/gpt-oss-120b`. Select the backup `openai/gpt-oss-20b` manually. Scores from different models are not comparable.

## 11. Milestone 4 dashboard

Complete server analysis and health runs save a project snapshot beside Chroma. Individual Agents page requests remain in browser session storage. Dashboard reads compare saved document IDs and filenames against the index. Upload, replacement and deletion update search immediately without calling the model. The dashboard marks older evidence as stale until an explicit full run succeeds. **Update insights** runs scope, risk and blocker in order with an optional delay. A temporary file and atomic replacement preserve the previous result on provider failure.

See [technical documentation](TECHNICAL_DOCUMENTATION.md) for the persistence format, [test plan](TEST_PLAN.md) for coverage and [demo script](DEMO_SCRIPT.md) for the walkthrough.
