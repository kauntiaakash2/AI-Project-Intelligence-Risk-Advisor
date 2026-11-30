"""Command-line ingest + search.

  python -m scripts.ingest_cli --project demo --add sample_docs/*
  python -m scripts.ingest_cli --project demo --query "What are the deadlines?" -k 3
  python -m scripts.ingest_cli --project demo --list
"""
import argparse
import sys
from pathlib import Path

from app.config import SUPPORTED_EXTENSIONS
from app.ingestion.parsers import IngestionError
from app.rag.pipeline import KnowledgeBase


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--project", required=True)
    ap.add_argument("--add", nargs="*", default=[])
    ap.add_argument("--query")
    ap.add_argument("--list", action="store_true")
    ap.add_argument("-k", type=int, default=3)
    a = ap.parse_args()

    try:
        kb = KnowledgeBase(a.project)
    except ValueError as exc:
        print(f"Error: {exc}")
        return 1

    for path in a.add:
        if Path(path).suffix.lower() not in SUPPORTED_EXTENSIONS:
            print(f"[skip] {path}: unsupported type")
            continue
        try:
            r = kb.ingest_file(path)
            print(f"[ok]   {r.filename}: {r.chunks_indexed} chunks, {r.word_count} words", *r.warnings)
        except IngestionError as e:
            print(f"[fail] {path}: {e}")
    if a.list:
        for d in kb.documents():
            print(f"{d['doc_id']}  {d['filename']:<28} {d['source_type']:<5} {d['chunks']} chunks")
    if a.query:
        for i, h in enumerate(kb.retrieve(a.query, a.k), 1):
            md = h["metadata"]
            print(f"\n#{i}  score={h['score']}  {md['filename']} (chunk {md['chunk_index']})")
            print("   " + h["text"][:300].replace("\n", " "))
    return 0


if __name__ == "__main__":
    sys.exit(main())
