"""Rebuild indexed files from original upload bytes, preserving the upload timeline."""
import argparse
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
    try:
        count = kb.reindex(args.source, preview=not args.yes)
    except ValueError as exc:
        parser.error(str(exc))
    print(f"{count} documents, target {version(config)}")


if __name__ == "__main__":
    main()
