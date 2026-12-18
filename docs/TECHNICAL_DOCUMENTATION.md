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

FastAPI serves HTML, CSS, JavaScript and the API on one origin. The portal targets North Star and stores recent results and chat in session storage. Run all publishes a complete snapshot. With partial=true successful sections can be inspected even after a provider error. Partial and individual runs do not replace the snapshot. The dashboard can be read from a different browser using the same project ID. Neither loading a page nor indexing documents asks the LLM for an answer.

## Data and retrieval

- A Section holds text, kind and optional PDF page. A Document holds sections, original filename, source type, parser metadata and a content identifier from the first 12 hexadecimal characters of SHA-1. The identifier is for deduplication.
- A Chunk holds its document ID, index, text, source metadata and page range. A chunk ID combines the document ID with a zero-padded index. IngestResult returns identifiers, file type, counts and warnings.
- PDF extraction uses pdfplumber and preserves page numbers. A scanned document without extractable text fails. DOCX processing preserves paragraph and table order. CSV labels each cell with its header and renders blank cells as `(blank)` so missing assignments remain visible. TXT and Markdown are decoded as text.
- Paragraphs are packed to the configured word budget. Overlap from the previous body can extend the final text beyond that budget. CSV rows stay whole without overlap. An unusually long row can exceed the budget.
- The embedding backend produces local normalized vectors. Use a separate Chroma directory when changing embedding models. The hash backend is for deterministic tests. One collection per project uses cosine distance. Retrieval asks for three times the requested count, keeps original rank and removes repeats by filename and whitespace-normalized text.
- A same-name upload removes older indexed versions. Identical bytes share a document ID even under different names. Deletion removes vectors. Uploaded originals and saved snapshots need their own retention policy.

## Generation and evidence

Scope extracts goals, dated milestones, deliverables, exclusions and responsibilities. Risk receives JSON scope context. Code derives severity and category. The model proposes forecast and mitigation. Blocker extracts actions, dependencies and pending decisions. Documentation generates stories with acceptance criteria, a risk register and actions.

Hybrid selection includes small projects in full and combines vector and BM25 ranks for larger ones. See [the architecture](ARCHITECTURE.md) for details. Pydantic validates JSON with one correction attempt. Verification ignores model-provided flags and checks each quote against a retrieved chunk of the named file. Quotes must contain 20–200 characters after whitespace and case normalization. A matched table row may use the compact representation. The dashboard displays verified items only. A matching quote cannot prove that the interpretation or forecast follows from it.

The assistant uses the previous user question to clarify retrieval and up to six recent turns for conversational context. Only retrieved text can support a citation. When any citation fails verification the assistant declines to assert an answer. Check each claim against its citations, especially for answers with several claims.

## Project health and snapshots

For current snapshots and new analyses, the server supplements sampled model output with explicit records across the index. It recognizes numbered Markdown risk headings with severity and an open status, numbered pending decisions marked Pending, and CSV tasks marked Blocked. Each blocked task counts separately, even when several tasks share a dependency. Risk severity here comes from the register. The status and heading quotes are checked separately. Controlled risks, proposed decisions and unverified model quotes do not enter these counts. Other document formats still depend on extraction. Historical snapshots with different document fingerprints stay separate.

The portal reports partial coverage and rejected evidence. Analyses with coverage metadata need verified risks and at least one verified blocker or pending decision to show a score. Missing evidence can also suppress legacy scores when coverage is partial, quotes failed verification or all scope categories are present. Older partial-scope estimates without coverage metadata may still display with a warning. Health loads the current dashboard snapshot on navigation without calling the model.

Scope clarity awards 25 points for each verified category among goals, milestones, deliverables and responsibilities. Without scope evidence the score is unavailable. Timeline health starts at 100 and subtracts 30, 15 or 5 per verified high, medium or low risk. Blocker health starts at 100 and subtracts 25 per verified blocker and 10 per verified pending decision. Penalties stop at zero. Dashboard health is the rounded arithmetic mean. Health also provides a weighted score using the selected profile or keyword matches in verified findings. Industry targets are internal planning thresholds. They do not represent peer measurements.

The server captures the inventory before generation and writes the complete result, UTC time, model, file metadata and sorted document IDs to a temporary sibling file. Atomic replacement publishes `<parent of CHROMA_PATH>/insights/<project>/analysis.json`. A failed agent leaves the previous snapshot intact. Dashboard reads compare filenames and IDs to classify additions, removals and replacements. Changes during a run can make its result immediately stale. Refresh regenerates the analysis over the current index. The pause applies to dashboard refresh, the portal's Run all, window analysis and the agent CLI. Avoid concurrent writes to a project because the last completed save wins.

## HTTP API

| Method | Route | Operation |
|---|---|---|
| GET | `/health` | Health |
| GET | `/settings/llm` | Llm Settings |
| PUT | `/settings/llm` | Update Llm Settings |
| POST | `/projects/{project_id}/documents` | Upload Document |
| GET | `/projects/{project_id}/documents` | List Documents |
| GET | `/projects/{project_id}/index-status` | Compare stored and configured index versions |
| POST | `/projects/{project_id}/reindex` | Rebuild embeddings from retained originals without calling the LLM |
| DELETE | `/projects/{project_id}/documents/{doc_id}` | Delete Document |
| POST | `/projects/{project_id}/query` | Query |
| GET | `/projects/{project_id}/dashboard` | Project Dashboard |
| POST | `/projects/{project_id}/insights/refresh` | Refresh Insights |
| GET | `/projects/{project_id}/analysis-plan` | Preview optional window count and model calls |
| POST | `/projects/{project_id}/analyze` | Analyze |
| POST | `/projects/{project_id}/documentation` | Generate Documentation |
| POST | `/projects/{project_id}/health-score` | Project Health Score |
| POST | `/projects/{project_id}/ask` | Ask Project |

Use `/docs` for request schemas. Upload multipart field `file`, query with `query` and `k`, and ask with `question` and optional `history`. Analysis accepts `agent=all|scope|risks|blockers`. Health accepts `industry=auto` or a named profile. The Health button sends `refresh=true` to run all three agents, even with a current snapshot. Opening the page only reads the dashboard. Successful analyze, documentation and health-score responses report application-level model invocations in `X-Model-Calls`. This includes schema retries and excludes internal provider and SDK retries. Refresh is synchronous. Model configuration errors return HTTP 503 and agent failures return HTTP 502.

## Configuration

Environment variables override local dotenv values. The following runtime defaults come from `app/config.py`. The primary Groq model is `openai/gpt-oss-120b`. Select backup `openai/gpt-oss-20b` manually. Scores from different models are not comparable.

| Variable | Default | Purpose |
|---|---|---|
| EMBEDDING_BACKEND | sentence-transformers | Use hash for offline tests |
| EMBEDDING_MODEL | all-MiniLM-L6-v2 | Local semantic model |
| CHROMA_PATH | data/chroma | Persistent vector store |
| UPLOAD_DIR | data/uploads | Original files by project |
| CHUNK_MAX_WORDS | 200 | Paragraph packing budget |
| CHUNK_OVERLAP_WORDS | 30 | Context carried between text chunks |
| MAX_UPLOAD_MB | 20 | Per-file limit |
| ADMIN_TOKEN | empty | Settings access control |
| LLM_PROVIDER | groq | Groq or Gemini |
| GROQ_API_KEY | empty | Provider credential |
| GROQ_MODEL | openai/gpt-oss-120b | Selected Groq model |
| GEMINI_API_KEY | empty | Optional provider credential |
| GEMINI_MODEL | gemini-3.7-flash | Selected Gemini model |
| AGENT_MAP_REDUCE | false | Offer explicit, confirmed window analysis |
| QUERY_VERSION | hybrid | Use legacy for the original retrieval strategy |
| AGENT_FULL_CONTEXT_WORDS | 1200 | Configured via AGENT_FULL_CONTEXT_WORDS, bounded by context cap |
| INDEX_VERSION | 2 | Chunk metadata revision |
| AGENT_LEXICAL | true | AGENT_LEXICAL enables BM25 |
| AGENT_MMR | true | AGENT_MMR diversifies passages |
| AGENT_SIMILARITY_FLOOR | -1 | AGENT_SIMILARITY_FLOOR, no dense cutoff by default |
| AGENT_K_PER_QUERY | 3 | Hits per retrieval query |
| AGENT_MAX_CONTEXT_WORDS | 1200 | Retrieved word budget |
| INSIGHTS_AGENT_PAUSE_SECONDS | 0 | Template recommends 20 seconds between refresh agents |
| OPENAI_API_KEY | empty | Unused setting |
| OPENAI_MODEL | gpt-4o-mini | Unused setting |

The template also lists `GROQ_REASONING_EFFORT`, `GROQ_MAX_COMPLETION_TOKENS` and `GROQ_FALLBACK_MODEL`. These are reserved examples. The current Groq client sends JSON mode and does not read those options. A word budget cannot guarantee the provider's token budget.

## Security and operation

Settings reads and writes require a matching `X-Admin-Token` when configured. Otherwise the accepted hosts are IPv4 and IPv6 loopback and the test client. Settings can write provider credentials to local configuration. Keep credentials and generated outputs private. Project IDs allow 1–50 letters, digits, underscores and hyphens. They partition data but provide no access control. Restrict network exposure and add user authorization before shared deployment.

Uploads use random storage names and an extension allowlist. The application stops copying oversized files, removes the partial copy and returns HTTP 413. Set request limits at the network boundary too. Explicit generation sends retrieved document text and, for chat, recent conversation to the selected provider. Review confidentiality and treat uploaded instructions as untrusted. Missing retrieval context, unsupported scans and provider limits can affect completeness.

Install `requirements-dev.txt` and run `EMBEDDING_BACKEND=hash python -m pytest -q`. Tests use temporary project stores and scripted responses. See [the test plan](TEST_PLAN.md) for the separate opt-in live flow.

### Reviewing results in the portal

Agents reads the saved dashboard on navigation. Each new agent result includes
`coverage` with `documents`, `chunks_shown` and `chunks_total`. A partial run can
leave individual results in the current tab until a full run succeeds. Older
snapshots omit coverage. Generate lists suggested fields separately from source
quotes and includes the suggestions in each Markdown download.

Chat shows task counts when available for status questions. The
`answer_confidence` field describes citation support. Refusals and reported
conflicts receive low, a single verified source receives medium and multiple
verified sources without a reported conflict receive high. Sources can still
be incorrect or share the same underlying information.

Workspace checks index versions on load and after uploads. Re-index documents
uses the configured embedding backend. Keep the original files available.
For files originally indexed through the CLI, supply the original directory
to `scripts/reindex.py --project northstar --source DIRECTORY --yes`.
Originals are checked before rebuilding. Writes happen per document, so an
interrupted rebuild may leave a mix of versions. Refresh the workspace and
retry. Re-indexing leaves existing findings intact. Run the agents explicitly
to replace them.

Run the offline portal tests with `npm test --prefix frontend/dashboard` after
installing development dependencies in that directory.
