# AI Project Intelligence & Risk Advisor - Milestone 1

[![CI](https://github.com/kauntiaakash2/AI-Project-Intelligence-Risk-Advisor/actions/workflows/ci.yml/badge.svg)](https://github.com/kauntiaakash2/AI-Project-Intelligence-Risk-Advisor/actions/workflows/ci.yml)

Document ingestion + RAG knowledge base (PDF, DOCX, CSV, TXT -> chunks -> embeddings -> ChromaDB).
Design details: `docs/ARCHITECTURE.md`.

## Project management documents

The Agile plan, defect tracker, and unit test plan are in [`docs/project_management/`](docs/project_management/):

- [Agile_v0_1_1.xlsx](docs/project_management/Agile_v0_1_1.xlsx)
- [Defect_Tracker_v0_1_1.xlsx](docs/project_management/Defect_Tracker_v0_1_1.xlsx)
- [Unit_Test_Plan_v0_1_1.xlsx](docs/project_management/Unit_Test_Plan_v0_1_1.xlsx)

## Setup
```bash
python -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env               # optional
```
First run downloads the embedding model (~90 MB, needs internet once).
For a fully offline run, set `EMBEDDING_BACKEND=hash` (lower quality; for testing).
For development, install `pip install -r requirements-dev.txt`; it includes the runtime and test requirements.

## Try it
```bash
python -m scripts.make_samples                                   # creates sample_docs/
python -m scripts.ingest_cli --project demo --add sample_docs/* --list
python -m scripts.ingest_cli --project demo --query "Which tasks have no owner?" -k 3
```

## API
```bash
uvicorn app.main:app --reload      # interactive docs: http://127.0.0.1:8000/docs
curl -F "file=@sample_docs/proposal.pdf" http://127.0.0.1:8000/projects/demo/documents
curl -X POST http://127.0.0.1:8000/projects/demo/query \
     -H "Content-Type: application/json" -d '{"query":"project deadlines","k":3}'
```

## Tests
```bash
pip install -r requirements-dev.txt
pytest -q          # run offline using the hash embedder
```

## Milestone 2 - agents (Groq by default, Gemini optional)
Three agents share one loop (`app/agents/base.py`): Scope and Deliverable, Risk and Delivery Forecasting,
Blocker and Action Item. Each runs several targeted retrievals, asks the LLM for JSON, validates it with Pydantic
(one retry on bad output), then checks every evidence quote against the retrieved text.

```bash
# .env:  LLM_PROVIDER=groq  and  GROQ_API_KEY=...   (key from https://console.groq.com/keys)
python -m scripts.ingest_cli --project demo --add sample_docs/*       # if not already indexed
python -m scripts.run_agents --project demo --out outputs/demo.json   # all three agents
python -m scripts.run_agents --project demo --agent risks             # or one agent
python -m scripts.validate_agents outputs/demo.json sample_docs/ground_truth.json
# or in the browser: POST /projects/{project_id}/analyze?agent=all at /docs
```
Every item has `evidence` (a quote), `source` (file) and `verified` (set by code: true only if the quote
really appears in the retrieved text). Treat `verified: false` items as unconfirmed.

Validation results: [docs/validation_results.md](docs/validation_results.md).
