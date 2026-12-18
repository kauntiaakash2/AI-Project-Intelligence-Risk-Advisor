"""KnowledgeBase: the one object the API, CLI and (in Milestone 2) agents talk to."""
from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path

from app.config import get_settings
from app.ingestion.loader import document_id, load_document
from app.models import IngestResult
from app.rag.chunker import chunk_document
from app.rag.embedder import get_embedder
from app.rag.vector_store import VectorStore


from app.rag.context import kind as document_kind, QUERY_VERSION


def version(settings):
    if settings.query_version != QUERY_VERSION:
        return "legacy"
    return (f"{settings.index_version}:{settings.chunk_max_words}:{settings.chunk_overlap_words}:"
            f"{settings.embedding_backend}:{settings.embedding_model}")


def embedding_text(text, metadata):
    if metadata.get("index_version", "legacy") == "legacy":
        return text
    page = f" page {metadata['page_start']}" if "page_start" in metadata else ""
    return f"{metadata['filename']} [{metadata['document_type']}]{page}\n{text}"


class KnowledgeBase:
    def __init__(self, project_id: str):
        self.project_id = project_id
        self.store = VectorStore(project_id)

    def index_status(self):
        target = version(get_settings())
        outdated = [doc["filename"] for doc in self.documents() if doc["index_version"] != target]
        return {"out_of_date": bool(outdated), "outdated_files": outdated, "index_version": target}

    def reindex(self, source: Path | None = None, *, preview=False):
        """Resolve every original before replacing any vectors. Never use display names as paths."""
        folder = source or Path(get_settings().upload_dir) / self.project_id
        docs = self.documents()
        if not docs:
            return 0
        files = {document_id(p): p for p in folder.glob("*") if not p.is_symlink() and p.is_file()}
        for doc in docs:
            if doc["doc_id"] not in files:
                raise ValueError("Missing original bytes for " + doc["filename"] + ". Upload it again.")
        if not preview:
            for doc in docs:
                self.ingest_file(files[doc["doc_id"]], doc["filename"], rebuilding=True)
        return len(docs)

    def ingest_file(self, path: str | Path, original_name: str | None = None,
                    batch: str | None = None, *, rebuilding=False) -> IngestResult:
        s = get_settings()
        doc = load_document(path, original_name)
        hybrid = s.query_version == QUERY_VERSION
        limit = min(s.chunk_max_words, 72 if doc.source_type == "csv" else 96) if hybrid else s.chunk_max_words
        overlap = min(s.chunk_overlap_words, limit // 6) if hybrid else s.chunk_overlap_words
        chunks = chunk_document(doc, limit, overlap)
        metadata = dict(index_version=version(s), document_type=document_kind(doc.filename, " ".join(
            section.text for section in doc.sections[:8])))
        embeddings = get_embedder().embed([embedding_text(c.text, {**c.metadata(), **metadata}) for c in chunks])

        documents = self.store.list_documents()
        older_versions = [
            existing for existing in documents
            if existing["filename"] == doc.filename and existing["doc_id"] != doc.doc_id
        ]
        # A multi-file picker selection arrives as separate requests with one batch ID.
        same = next((d for d in documents if d["doc_id"] == doc.doc_id
                     and d["filename"] == doc.filename), None)
        if rebuilding and (not same or older_versions):
            raise ValueError("Documents changed during re-indexing. Refresh and try again.")
        if same:
            upload = {key: same[key] for key in ("upload_kind", "uploaded_at", "upload_batch")
                      if same.get(key)}
        else:
            first_batch = not documents or (batch and any(
                d["upload_kind"] == "initial" and d.get("upload_batch") == batch for d in documents))
            kind = "initial" if first_batch else "added"
            upload = {"upload_kind": "updated" if older_versions else kind,
                      "uploaded_at": datetime.now(timezone.utc).isoformat()}
            if batch:
                upload["upload_batch"] = batch
        for existing in older_versions:
            self.store.delete_document(existing["doc_id"])
        if not rebuilding:
            self.store.delete_document(doc.doc_id)
        self.store.add_chunks(chunks, embeddings, {**upload, **metadata})
        if rebuilding:
            # Upsert first so an incompatible embedding dimension cannot erase the old index.
            self.store.prune_chunks(doc.doc_id, {chunk.chunk_id for chunk in chunks})
        warnings = list(doc.metadata.get("warnings", []))
        if any(d["index_version"] != version(s) and d["filename"] != doc.filename for d in documents):
            warnings.append("Older index settings detected. Reindex this project with "
                            f"python scripts/reindex.py --project {self.project_id} --yes")
        if older_versions:
            warnings.append(f"Replaced {len(older_versions)} older version(s) of {doc.filename}")
        return IngestResult(
            doc_id=doc.doc_id, filename=doc.filename, source_type=doc.source_type,
            chunks_indexed=len(chunks), word_count=doc.word_count,
            warnings=warnings,
        )

    def retrieve(self, query: str, k: int = 5) -> list[dict]:
        if not query.strip():
            return []
        q_vec = get_embedder().embed([query])[0]
        hits = self.store.query(q_vec, k * 3)
        unique_hits = []
        seen: set[tuple[str, str]] = set()
        for hit in hits:
            text = " ".join(hit["text"].split())
            key = (hit["metadata"]["filename"], text)
            if key in seen:
                continue
            seen.add(key)
            unique_hits.append(hit)
            if len(unique_hits) == k:
                break
        return unique_hits

    def documents(self) -> list[dict]:
        return self.store.list_documents()

    def remove_document(self, doc_id: str) -> None:
        self.store.delete_document(doc_id)
