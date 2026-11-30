# AI Project Intelligence & Risk Advisor - Milestone 1

Milestone 1 implements document ingestion and a per-project RAG knowledge base for PDF, DOCX, CSV, TXT, and Markdown files.
Design details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Setup

```bash
python -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env               # optional
```

The first run downloads the embedding model (about 90 MB). For an offline run, set `EMBEDDING_BACKEND=hash` in `.env`.

## Try it

```bash
python -m scripts.make_samples
python -m scripts.ingest_cli --project demo --add sample_docs/* --list
python -m scripts.ingest_cli --project demo --query "Which tasks have no owner?" -k 3
```

## API

```bash
uvicorn app.main:app --reload      # interactive API docs: http://127.0.0.1:8000/docs
curl -F "file=@sample_docs/proposal.pdf" http://127.0.0.1:8000/projects/demo/documents
curl -X POST http://127.0.0.1:8000/projects/demo/query \
     -H "Content-Type: application/json" -d '{"query":"project deadlines","k":3}'
```

Project IDs must be 1–50 letters, digits, underscores, or hyphens. Uploaded files and the Chroma database are stored under `data/`.

## Tests

```bash
pytest -q
```
