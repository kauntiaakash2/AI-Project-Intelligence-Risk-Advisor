"""KnowledgeBase: the one object the API, CLI and (in Milestone 2) agents talk to."""
from __future__ import annotations

from pathlib import Path

from app.config import get_settings
from app.ingestion.loader import load_document
from app.models import IngestResult
from app.rag.chunker import chunk_document
from app.rag.embedder import get_embedder
from app.rag.vector_store import VectorStore


class KnowledgeBase:
    def __init__(self, project_id: str):
        self.project_id = project_id
        self.store = VectorStore(project_id)

    def ingest_file(self, path: str | Path, original_name: str | None = None) -> IngestResult:
        s = get_settings()
        doc = load_document(path, original_name)
        chunks = chunk_document(doc, s.chunk_max_words, s.chunk_overlap_words)
        embeddings = get_embedder().embed([c.text for c in chunks])
        self.store.delete_document(doc.doc_id)          # replace any older version
        self.store.add_chunks(chunks, embeddings)
        return IngestResult(
            doc_id=doc.doc_id, filename=doc.filename, source_type=doc.source_type,
            chunks_indexed=len(chunks), word_count=doc.word_count,
            warnings=doc.metadata.get("warnings", []),
        )

    def retrieve(self, query: str, k: int = 5) -> list[dict]:
        if not query.strip():
            return []
        q_vec = get_embedder().embed([query])[0]
        return self.store.query(q_vec, k)

    def documents(self) -> list[dict]:
        return self.store.list_documents()

    def remove_document(self, doc_id: str) -> None:
        self.store.delete_document(doc_id)
