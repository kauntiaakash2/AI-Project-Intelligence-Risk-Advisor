# AI Project Intelligence & Risk Advisor

[![CI](https://github.com/kauntiaakash2/AI-Project-Intelligence-Risk-Advisor/actions/workflows/ci.yml/badge.svg)](https://github.com/kauntiaakash2/AI-Project-Intelligence-Risk-Advisor/actions/workflows/ci.yml)

Upload your project documents (proposals, specs, meeting notes, task lists) and get a searchable knowledge base plus three analysis agents that extract the project's scope, delivery risks, blockers and action items. Milestone 3 adds document drafts, a project health score and conversational Q&A. The code checks returned evidence quotes against retrieved documents.

Built across four milestones.

| Milestone | What it delivers |
|---|---|
| 1 | Document ingestion (PDF, DOCX, CSV, TXT) and a RAG pipeline: chunking, embeddings, ChromaDB search |
| 2 | Three agents on top of the knowledge base: Scope and Deliverable, Risk and Delivery Forecasting, Blocker and Action Item |
| 3 | Grounded project-document drafts, an evidence-based health score, and conversational Q&A |
| 4 | Saved dashboard, incremental updates, evidence evaluation and end-to-end tests |

## How it works

```
 Upload (web UI / API / CLI)
        |
        v
 Ingestion ---> Chunker ---> Embedder ---> ChromaDB (one collection per project)
 (parsers)                                        |
                                                  | retrieve(query, k)
                                                  v
                  Scope | Risk | Blocker | Documentation agents  --->  JSON with evidence
                  Health scoring and Q&A use the same indexed project documents
```

Each agent runs several targeted searches, sends the retrieved text to an LLM (Groq by default, Gemini optional), validates the JSON reply against a schema (one retry on bad output), and then marks every item `verified` or not. Design details are in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Quick start

Requires Python 3.10 or newer (CI tests run on 3.10 and 3.12).

```bash
git clone https://github.com/kauntiaakash2/AI-Project-Intelligence-Risk-Advisor.git
cd AI-Project-Intelligence-Risk-Advisor

python -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env               # Windows: copy .env.example .env
```

The first run downloads the embedding model (about 90 MB, needs internet once). For a fully offline smoke test, set `EMBEDDING_BACKEND=hash` in `.env` (much lower search quality, for testing only).

For the agents, add a free key from https://console.groq.com/keys to `.env`:

```
LLM_PROVIDER=groq
GROQ_API_KEY=your_key_here
```

You can also set the provider, key and model from the web UI instead of editing `.env`.

### Run the web app

```bash
uvicorn app.main:app --reload
```

- Web UI: http://127.0.0.1:8000/ introduces dedicated Workspace, Agents, Document Generation, Health and Dashboard pages. Workspace contains uploads, indexed files and model settings for North Star. Current session results carry across pages.
- Project chat: the bottom-right chat bubble is available on the landing and workflow pages. It keeps each project's conversation in the browser session, displays checked source quotes, and offers suggested questions. Click outside the panel or press Escape to close it.
- Agents: run an individual agent to refresh its results. Run all requests a fresh consolidated analysis. Successful sections remain available locally after a partial failure. Findings open one section at a time and scroll the selected heading into view. Risk severity uses red for high, amber for moderate, and green for low.
- Document Generation: review generated user stories, risk-register entries and action items, then download each document as Markdown.
- API docs: http://127.0.0.1:8000/docs

### Try it from the command line

```bash
python -m scripts.make_samples            # regenerates the four sample documents
python -m scripts.ingest_cli --project demo --add sample_docs/proposal.pdf sample_docs/srs.docx sample_docs/meeting_notes.txt sample_docs/tasks.csv --list
python -m scripts.ingest_cli --project demo --query "Which tasks have no owner?" -k 3
python -m scripts.run_agents --live --yes --project demo --out outputs/demo.json
python -m scripts.validate_agents outputs/demo.json sample_docs/ground_truth.json
```

Index the documents by name, as above. `sample_docs/` also holds `ground_truth.json`, which is the answer key for validation and is not a document to ingest.

Project IDs may only contain letters, digits, `_` and `-` (1 to 50 characters).

## What the agents return

| Agent | Output |
|---|---|
| Scope and Deliverable | goals, milestones with dates, deliverables, out-of-scope items, responsibilities |
| Risk and Delivery Forecasting | risks with category, severity, likely delivery impact and a suggested mitigation |
| Blocker and Action Item | action items (owner, due date, status), blockers, pending decisions |
| Documentation Generation | draft user stories, risk register and action items |

Every item includes:

- `evidence`: a word-for-word quote from the documents
- `source`: the file the quote came from
- `verified`: set by code, `true` only if the quote is found in the retrieved text

Treat items with `verified: false` as unconfirmed and check them by hand. A `verified: true` item proves the quote exists, not that the model interpreted it correctly.

## Milestone 2 validation results

Tested on the four bundled sample documents (PDF, DOCX, TXT, CSV) against a hand-written answer key of 19 expected items. In three runs with Groq, 18 of 19 expected items (95%) were found each time, a different item was missed each time, and no returned item had an unverified quote. This is a small test set written by the project author, so it shows the pipeline works, not general accuracy. LLM output varies slightly between runs.

Full results: [docs/validation_results.md](docs/validation_results.md).

## API

| Method | Path | Purpose |
|---|---|---|
| POST | `/projects/{project_id}/documents` | Upload and index a file |
| GET | `/projects/{project_id}/documents` | List indexed documents |
| DELETE | `/projects/{project_id}/documents/{doc_id}` | Remove a document |
| POST | `/projects/{project_id}/query` | Search: `{"query": "...", "k": 5}` |
| POST | `/projects/{project_id}/analyze?agent=all` | Run agents: `all`, `scope`, `risks` or `blockers` |
| POST | `/projects/{project_id}/documentation` | Draft user stories, a risk register and action items |
| POST | `/projects/{project_id}/health-score` | Score verified scope, risks and blockers |
| POST | `/projects/{project_id}/ask` | Ask a question with optional conversation history; receive checked citations |
| GET / PUT | `/settings/llm` | Read or change the LLM provider, key and model |
| GET | `/projects/{project_id}/dashboard` | Read saved findings, health and document changes |
| POST | `/projects/{project_id}/insights/refresh` | Run the three analysis agents sequentially and save |
| GET | `/health` | Health check |

## Configuration

All values go in `.env` (see `.env.example`).

| Variable | Default | Meaning |
|---|---|---|
| `LLM_PROVIDER` | `groq` | `groq` or `gemini` |
| `GROQ_API_KEY`, `GROQ_MODEL` | empty, `openai/gpt-oss-120b` | Groq settings |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | empty, `gemini-3.7-flash` | Gemini settings |
| `AGENT_K_PER_QUERY` | `3` | Chunks retrieved per search; controls the candidate pool for larger projects |
| `EMBEDDING_BACKEND`, `EMBEDDING_MODEL` | `sentence-transformers`, `all-MiniLM-L6-v2` | Embeddings; `hash` is for offline tests only |
| `CHUNK_MAX_WORDS`, `CHUNK_OVERLAP_WORDS` | `200`, `30` | Legacy chunk size and overlap, capped in hybrid mode |
| `AGENT_MAX_CONTEXT_WORDS` | `1200` | Retrieved word budget, with at least one chunk when available |
| `INSIGHTS_AGENT_PAUSE_SECONDS` | `0` | Delay between refresh agents. The sample configuration recommends 20 seconds. |
| `MAX_UPLOAD_MB` | `20` | Upload size limit |
| `CHROMA_PATH`, `UPLOAD_DIR` | `data/chroma`, `data/uploads` | Where data is stored |

Use `openai/gpt-oss-120b` as the primary model and select `openai/gpt-oss-20b` manually as the backup. Scores from different models are not comparable. The smaller context reduces pressure on the 8,000 tokens-per-minute quota. Prompt length and output still count. The current Groq client ignores the reasoning, completion cap and fallback placeholders in the template.

## Project layout

```
app/
  main.py            FastAPI app and API routes
  insights.py        Saved analysis and inventory changes
  config.py          Settings and .env handling
  models.py          Document, Chunk and result models
  ingestion/         File parsers (PDF, DOCX, CSV, TXT) and the loader
  rag/               Chunker, embedder, ChromaDB store, KnowledgeBase
  agents/            Analysis and documentation agents, Q&A, health scorer, LLM clients
  static/            Web UI
scripts/             CLI tools: ingest, run agents, validate, make samples
sample_docs/         Four sample documents and validation keys
tests/               Automated tests
docs/                Architecture and project-management files
```

## Tests

```bash
pip install -r requirements-dev.txt
pytest -q
```

See [the quality report](docs/QUALITY_REPORT.md) for measured test counts. The tests run offline with the hash embedder and a scripted fake LLM, so no API key or model download is needed.

## Milestone 3

Use the web UI to generate project-document drafts, calculate a project health score, or ask follow-up questions about uploaded files. The Q&A API accepts `{"question": "Are we on track?", "history": []}`. Each answer includes source quotes checked against retrieved chunks; when no quote can be verified, it returns no asserted answer.

After ingesting documents into `demo`, the three Milestone 3 API operations can also be called directly:

```bash
curl -X POST http://127.0.0.1:8000/projects/demo/documentation
curl -X POST http://127.0.0.1:8000/projects/demo/health-score
curl -X POST http://127.0.0.1:8000/projects/demo/ask \
  -H "Content-Type: application/json" \
  -d '{"question":"What are our biggest risks?","history":[]}'
```

The health score is a 0–100 heuristic: equal parts scope clarity, timeline risk and blockers. It counts only findings whose evidence quote was verified. An empty project or one with no verified scope evidence has no score. The method and dimension scores are returned with the result. A score is not a delivery forecast. Generated drafts and answers still need human review for correct interpretation.

The web dashboard also shows a weighted score for a selected industry profile (general, software, education, healthcare, finance or commerce). Automatic selection uses verified document findings; the profile can be chosen manually. A radar graph compares the three dimensions with their profile targets; hover over a node or focus it with the keyboard to see the score, target and difference. Other views show weighted score contributions, scope evidence coverage, point deductions, dimension gaps, verified risk mix, and the findings behind the calculation. Targets are **internal planning thresholds**, not measured industry peer averages. Use `POST /projects/{project_id}/health-score?industry=software` to select a profile through the API.

Provider errors explain invalid API keys, repeated JSON validation failures and daily token limits. Daily token limits stop immediately rather than retrying; continuing requires available provider quota. Opening Health reads saved results for free. Clicking **Calculate project health** requests a fresh run of all three agents and consumes quota. The API without `refresh=true` can reuse a current snapshot.

Offline tests cover Q&A retrieval and citation checks on the bundled PDF, DOCX, TXT and CSV files. The 19-item answer key above measures Milestone 2 only; live model accuracy for Milestone 3 has not yet been measured.

## Privacy and security notes

- Document text is sent to the LLM provider you choose (Groq or Google) when you run the agents. Do not use confidential documents unless that is acceptable.
- The app is built for local use and has no login. Without `ADMIN_TOKEN`, the `/settings/llm` endpoints only accept loopback clients. When `ADMIN_TOKEN` is set, send it in the `X-Admin-Token` header to use these endpoints.
- Never commit your `.env` file. It is already listed in `.gitignore`.

## Known limitations

- Scanned PDFs are not supported (no OCR); they are rejected with a clear message.
- The embedding model is English-focused.
- Uploading a changed file with the same name replaces its older version in that project. Search results also remove exact duplicate text from the same filename.
- Agent output varies slightly between runs, and results should be reviewed by a person.

## Milestone 4

From the North Star workspace, open [Dashboard](http://127.0.0.1:8000/dashboard.html). **Update insights** runs scope, risk and blocker agents sequentially. Run all saves a complete analysis. Single-agent and partial results stay in the browser. The previous complete snapshot survives a failed run.

The dashboard shows the last saved model and time, verified findings, equal-weight health and its dimensions. An upload, replacement or deletion changes retrieval immediately. Reopen Dashboard to see the changed filenames. A failed refresh leaves the previous snapshot available. Opening Dashboard and indexing files consume no LLM quota.

### Optional live checks

Install `requirements-dev.txt`. Use the indexed sample project for the validators and a new empty project for the end-to-end flow. Each command consumes model quota. The end-to-end script runs the API in-process, uploads the samples, adds and deletes a test note and saves the observed steps to `outputs/e2e_report.md`. Archive the report before repeating. Its pause applies between model-using endpoints.

```bash
python -m scripts.validate_assistant --live --yes --project demo --runs 1 --pause 20 --out outputs/chat.json
python -m scripts.validate_documentation --live --yes --project demo --out outputs/drafts.json
python -m scripts.e2e_live --live --yes --project demo_live --pause 20
```

The assistant check scores grounded answers, refusals and keyword-bearing citations. The draft check counts verified matches, field presence and missing evidence. Review the original quotes manually. Milestone 3 and 4 live results remain **TO BE FILLED AFTER LIVE RUN**.

See the [technical reference](docs/TECHNICAL_DOCUMENTATION.md), [project report](docs/PROJECT_REPORT.md), [test plan](docs/TEST_PLAN.md) and [demo walkthrough](docs/DEMO_SCRIPT.md).

## Project documents

The Agile plan, defect tracker and unit test plan are in [`docs/project_management/`](docs/project_management):

- [Agile_v0_1_1.xlsx](docs/project_management/Agile_v0_1_1.xlsx)
- [Defect_Tracker_v0_1_1.xlsx](docs/project_management/Defect_Tracker_v0_1_1.xlsx)
- [Unit_Test_Plan_v0_1_1.xlsx](docs/project_management/Unit_Test_Plan_v0_1_1.xlsx)

## Retrieval and answer quality

Read the [measured comparison](docs/QUALITY_REPORT.md), [prompt reference](docs/PROMPTS.md) and [architecture](docs/ARCHITECTURE.md). The default `QUERY_VERSION=hybrid` uses all small-project passages and fuses vector and BM25 rankings on larger indexes. `legacy` selects the previous chunking and ranking. The context ceiling is `AGENT_MAX_CONTEXT_WORDS`. Adjust `AGENT_FULL_CONTEXT_WORDS`, `AGENT_LEXICAL`, `AGENT_MMR` and `AGENT_SIMILARITY_FLOOR` in the environment. Defaults and comments are in `.env.example`.

Run these offline checks from the repository root after installing the development requirements.

```bash
python scripts/make_large_corpus.py
python scripts/eval_retrieval.py --strategy hybrid --corpus sample_docs_large
python scripts/diagnose_quality.py --strategy hybrid --corpus sample_docs_large --oracle
python scripts/stability_check.py --strategy hybrid --corpus sample_docs_large --runs 3
```

Replace `hybrid` with `legacy` for comparison. Use `--corpus DIRECTORY --truth FILE` for your own labelled project. These commands use temporary indexes. CLI tools that send excerpts to an LLM require both `--live` and `--yes`. Review the printed count before confirming. Provider retries can cost extra.

Existing indexes retain their original chunk boundaries. Preview a rebuild with `python scripts/reindex.py --project northstar`. Use the same backend and add `--yes` to apply it, or point `--source` at a directory of original bytes. Rebuilds update the existing index in place. Back up Chroma first and run Update insights afterwards. Change `INDEX_VERSION` when changing embedding text.

Optional exhaustive analysis is off by default. Set `AGENT_MAP_REDUCE=true` and restart the app. On Agents choose **Analyze all windows** and confirm the displayed call count. The CLI equivalent is `python -m scripts.run_agents --project northstar --map-reduce`. Repeat with `--live --yes` only if the estimate fits your quota. The normal actions stay single-pass.
