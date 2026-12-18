"""Rebuild indexed files from original upload bytes, preserving the upload timeline."""
import argparse
import hashlib
import sys
from pathlib import Path

if not __package__:
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.config import get_settings
from app.rag.pipeline import KnowledgeBase, version


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--project", required=True)
    parser.add_argument("--source", type=Path, help="Folder containing the original files")
    parser.add_argument("--yes", action="store_true", help="Apply the preview")
    args = parser.parse_args(argv)
    kb = KnowledgeBase(args.project)
    config = get_settings()
    source = args.source or Path(config.upload_dir)/args.project
    files = {hashlib.sha1(p.read_bytes()).hexdigest()[:12]: p for p in source.glob("*") if p.is_file()}
    docs = kb.documents()
    print(f"{len(docs)} documents, target {version(config)}")
    for doc in docs:
        if doc["doc_id"] not in files:
            parser.error("Missing original bytes for " + doc["filename"])
    if args.yes:
        for doc in docs:
            kb.ingest_file(files[doc["doc_id"]], doc["filename"])


if __name__ == "__main__":
    main()
