# Technical documentation

## Architecture

```text
Browser (app/static) --> FastAPI (app/main.py) <-- in-process end-to-end client
                            |
Upload --> parser --> sections --> chunks --> local embeddings --> project Chroma collection
                                                                    |
Query or explicit agent action <----- ranked, deduplicated excerpts --+
       |                                     |
       +-- search results                    +-- selected LLM provider
                                                       |
                                     JSON schema and source checks
                                         |          |           |
                                      drafts     answers     analysis
                                                                |
Dashboard GET <-- health calculation <-- saved snapshot <-------+
       +-------- compare saved and current document inventories
```

FastAPI serves HTML, CSS, JavaScript and the API on one origin. The browser stores the selected project in local storage and recent results and chat in session storage. The Agents page submits individual requests and can resume a partial run. Each complete server-side analysis, including health calculation and dashboard refresh, saves a project snapshot. The dashboard can be read from a different browser using the same project ID. Neither loading a page nor indexing documents asks the LLM for an answer.

## Data and retrieval

- A Section holds text, kind and optional PDF page. A Document holds sections, original filename, source type, parser metadata and a content identifier from the first 12 hexadecimal characters of SHA-1. The identifier is for deduplication.
- A Chunk holds its document ID, index, text, source metadata and page range. A chunk ID combines the document ID with a zero-padded index. IngestResult returns identifiers, file type, counts and warnings.
- PDF extraction uses pdfplumber and preserves page numbers. A scanned document without extractable text fails. DOCX processing preserves paragraph and table order. CSV labels each cell with its header and renders blank cells as `(blank)` so missing assignments remain visible. The CSV delimiter (comma, semicolon, tab or pipe) is detected. Rows whose cell count differs from the header keep their column order, label surplus values `Extra cell` and add a warning with row numbers. TXT, Markdown and CSV are decoded as UTF-16 only when the file has a byte-order mark, then as UTF-8, Windows-1252 or Latin-1.
- Paragraphs are packed to the configured word budget. Overlap from the previous body can extend the final text beyond that budget. CSV rows stay whole without overlap. An unusually long row can exceed the budget.
- The embedding backend produces local normalized vectors. Use a separate Chroma directory when changing embedding models. The hash backend is for deterministic tests. One collection per project uses cosine distance. Retrieval asks for three times the requested count, keeps original rank and removes repeats by filename and whitespace-normalized text.
- A same-name upload removes older indexed versions. Identical bytes share a document ID even under different names. Deletion removes vectors. Uploaded originals and saved snapshots need their own retention policy.

## Generation and evidence

Scope extracts goals, dated milestones, deliverables, exclusions and responsibilities. Risk receives scope milestones and responsibilities as context and returns severity, forecast and mitigation. Blocker extracts actions, dependencies and pending decisions. Documentation generates stories with acceptance criteria, a risk register and actions.

Each agent retrieves multiple queries, retains each chunk's best similarity, fits the highest scoring chunks into a word budget while keeping at least one available chunk, then orders excerpts by file and index. Remaining matches and then all other chunks are read in further calls, up to `AGENT_MAX_BATCHES`. Each batch is verified against its own text before results are merged. Every result has a `coverage` object, and the UI warns when only part of the project was read. The risk and blocker agents also check every CSV task row in code for blocked status, missing owner and passed due date. These findings have `origin: "rule"` and are added only when the model did not report them. Dates such as 03/04/2026 are ambiguous and are ignored. Pydantic validates JSON with one correction attempt. Verification ignores model-provided flags and checks each quote against a retrieved chunk of the named file. Quotes must contain at least eight characters after normalizing whitespace, case, and typographic quotes and dashes. A task-list quote may leave out cells if the rest are whole cells of one row, in order. The dashboard displays verified items only. A matching quote cannot prove that the interpretation or forecast follows from it.

The assistant uses the previous user question to clarify retrieval and up to six recent turns for conversational context. Only retrieved text can support a citation. The answer is a list of claims. A claim is kept only when one of its quotes is found in the named source and every number, date and recognised name in the claim appears in its quotes. Other claims are removed and counted in `dropped_claims`. When none remain the assistant declines to answer. These checks catch invented details. They cannot confirm that a quote supports the meaning of a claim, and a name at the start of a sentence can be missed, so review important answers.

## Project health and snapshots

Scope clarity awards 25 points for each verified category among goals, milestones, deliverables and responsibilities. Without scope evidence the score is unavailable. Timeline and blocker health each combine two parts. The task list gives up to 70 points: the share of dated open tasks that are not overdue, or of open tasks that are not blocked. Verified findings beyond the task list decide the other 30: each one removes a percentage of the points still left (high, medium and low risks 15, 8 and 3%; blockers 15%; pending decisions 5%). A finding that names a task already counted, or gives a total of them, is not counted again. Without a task list that has a status column, findings decide all 100 points. The split and percentages are authored heuristics. Scope and technical risks are listed but not scored. A dimension has no score when its agent did not run, when it returned only unverified findings, or when it found nothing after a partial reading and there is no task list. The overall score is then unavailable. Each dimension reports its unverified count and a high, medium or low confidence. Dashboard health is the rounded arithmetic mean. Health shows the same score. It adds supporting measures (planned dates, due work closed, finished on time, task ownership and evidence quality) that are percentages for context and never change the score. The target of 75 is an internal planning threshold, not a peer measurement.

The server captures the inventory before generation and writes the complete result, UTC time, model, file metadata and sorted document IDs to a temporary sibling file. Atomic replacement publishes `<parent of CHROMA_PATH>/insights/<project>/analysis.json`. A failed agent leaves the previous snapshot intact. Dashboard reads compare filenames and IDs to classify additions, removals and replacements. Changes during a run can make its result immediately stale. Refresh regenerates the analysis over the current index. The agent pause applies only to explicit dashboard refresh. Avoid concurrent writes to a project because the last completed save wins.

## HTTP API

| Method | Route | Operation |
|---|---|---|
| GET | `/health` | Health |
| GET | `/settings/llm` | Llm Settings |
| PUT | `/settings/llm` | Update Llm Settings |
| POST | `/projects/{project_id}/documents` | Upload Document |
| GET | `/projects/{project_id}/documents` | List Documents |
| DELETE | `/projects/{project_id}/documents/{doc_id}` | Delete Document |
| POST | `/projects/{project_id}/query` | Query |
| GET | `/projects/{project_id}/dashboard` | Project Dashboard |
| POST | `/projects/{project_id}/insights/refresh` | Refresh Insights |
| POST | `/projects/{project_id}/analyze` | Analyze |
| POST | `/projects/{project_id}/documentation` | Generate Documentation |
| POST | `/projects/{project_id}/health-score` | Project Health Score |
| POST | `/projects/{project_id}/ask` | Ask Project |

Use `/docs` for request schemas. Upload multipart field `file`, query with `query` and `k`, and ask with `question` and optional `history`. Analysis accepts `agent=all|scope|risks|blockers`. Refresh is synchronous. Model configuration errors return HTTP 503 and agent failures return HTTP 502.

## Configuration

Environment variables override local dotenv values. The following runtime defaults come from `app/config.py`. The primary Groq model is `openai/gpt-oss-120b`. Select backup `openai/gpt-oss-20b` manually. Scores from different models are not comparable.

| Variable | Default | Purpose |
|---|---|---|
| EMBEDDING_BACKEND | sentence-transformers | Use hash for offline tests |
| EMBEDDING_MODEL | all-MiniLM-L6-v2 | Local semantic model |
| CHROMA_PATH | data/chroma | Persistent vector store |
| UPLOAD_DIR | data/uploads | Original files by project |
| CHUNK_MAX_WORDS | 120 | Paragraph packing budget |
| CHUNK_OVERLAP_WORDS | 20 | Context carried between text chunks |
| MAX_UPLOAD_MB | 20 | Per-file limit |
| ADMIN_TOKEN | empty | Settings access control |
| LLM_PROVIDER | groq | Groq or Gemini |
| GROQ_API_KEY | empty | Provider credential |
| GROQ_MODEL | openai/gpt-oss-120b | Selected Groq model |
| GEMINI_API_KEY | empty | Optional provider credential |
| GEMINI_MODEL | gemini-3.7-flash | Selected Gemini model |
| AGENT_K_PER_QUERY | 3 | Hits per retrieval query |
| ASSISTANT_K | 8 | Chunks retrieved for each chat question |
| AGENT_MAX_CONTEXT_WORDS | 1200 | Word budget for each model call |
| AGENT_MAX_BATCHES | 5 | Most model calls per agent on a large project |
| INSIGHTS_AGENT_PAUSE_SECONDS | 0 | Template recommends 20 seconds between refresh agents and batches |
| OPENAI_API_KEY | empty | Unused setting |
| OPENAI_MODEL | gpt-4o-mini | Unused setting |

The template also lists `GROQ_REASONING_EFFORT`, `GROQ_MAX_COMPLETION_TOKENS` and `GROQ_FALLBACK_MODEL`. These are reserved examples. The current Groq client does not read those options. It sends JSON mode; if Groq rejects the reply as invalid JSON, it retries with low reasoning effort (gpt-oss models), then without JSON mode. A word budget cannot guarantee the provider's token budget.

## Security and operation

Settings reads and writes require a matching `X-Admin-Token` when configured. Otherwise the accepted hosts are IPv4 and IPv6 loopback and the test client. Settings can write provider credentials to local configuration. Keep credentials and generated outputs private. Project IDs allow 1–50 letters, digits, underscores and hyphens. They partition data but provide no access control. Restrict network exposure and add user authorization before shared deployment.

Uploads use random storage names and an extension allowlist. The application stops copying oversized files, removes the partial copy and returns HTTP 413. Set request limits at the network boundary too. Explicit generation sends retrieved document text and, for chat, recent conversation to the selected provider. Review confidentiality and treat uploaded instructions as untrusted. Missing retrieval context, unsupported scans and provider limits can affect completeness.

Install `requirements-dev.txt` and run `EMBEDDING_BACKEND=hash python -m pytest -q`. Tests use temporary project stores and scripted responses. See [the test plan](TEST_PLAN.md) for the separate opt-in live flow.
