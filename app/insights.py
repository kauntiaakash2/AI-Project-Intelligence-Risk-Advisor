"""Project dashboard snapshots, separate from the vector index."""
import json
from pathlib import Path

from app.agents.health import score_project_health
from app.config import get_settings
from app.rag.vector_store import _collection_name


def snapshot_path(project_id):
    _collection_name(project_id)  # Enforce the same ID rules before constructing a path.
    return Path(get_settings().chroma_path).parent / "insights" / project_id / "analysis.json"


def fingerprint(documents):
    return sorted(doc["doc_id"] for doc in documents)


def dashboard(kb):
    documents = kb.documents()
    path = snapshot_path(kb.project_id)
    saved = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    analysis = saved.get("analysis")
    return {
        "document_count": len(documents),
        "timestamp": saved.get("timestamp"),
        "model": saved.get("model"),
        "analysis": analysis,
        "health": score_project_health(analysis) if analysis else None,
        "stale": bool(saved) and fingerprint(documents) != saved["fingerprint"],
    }
