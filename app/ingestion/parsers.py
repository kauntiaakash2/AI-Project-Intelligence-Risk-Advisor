"""Format-specific parsers. Each returns (sections, metadata)."""
from __future__ import annotations

from pathlib import Path

import pandas as pd

from app.models import Section


class IngestionError(Exception):
    """Raised when a file cannot be turned into usable text."""


def parse_pdf(path: Path) -> tuple[list[Section], dict]:
    import pdfplumber

    sections: list[Section] = []
    warnings: list[str] = []
    try:
        with pdfplumber.open(path) as pdf:
            n_pages = len(pdf.pages)
            for i, page in enumerate(pdf.pages, start=1):
                text = (page.extract_text() or "").strip()
                if not text:
                    warnings.append(f"Page {i} has no extractable text (scanned image?)")
                    continue
                sections.append(Section(text=text, page=i, kind="text"))
    except Exception as exc:  # corrupt / encrypted files
        raise IngestionError(f"Could not read PDF: {exc}") from exc

    if not sections:
        raise IngestionError(
            "PDF contains no extractable text. It may be a scanned document; OCR is not supported yet."
        )
    return sections, {"pages": n_pages, "warnings": warnings}


def parse_docx(path: Path) -> tuple[list[Section], dict]:
    import docx
    from docx.table import Table
    from docx.text.paragraph import Paragraph

    try:
        document = docx.Document(str(path))
    except Exception as exc:
        raise IngestionError(f"Could not read DOCX: {exc}") from exc

    sections: list[Section] = []
    # Walk the body in order so tables stay next to the text that introduces them.
    for child in document.element.body.iterchildren():
        tag = child.tag.rsplit("}", 1)[-1]
        if tag == "p":
            p = Paragraph(child, document)
            text = p.text.strip()
            if not text:
                continue
            style_name = getattr(p.style, "name", "") or ""
            if style_name.lower().startswith("heading"):
                text = f"## {text}"
            sections.append(Section(text=text, kind="text"))
        elif tag == "tbl":
            table = Table(child, document)
            rows = []
            for row in table.rows:
                cells = [c.text.strip().replace("\n", " ") for c in row.cells]
                if any(cells):
                    rows.append(" | ".join(cells))
            if rows:
                sections.append(Section(text="\n".join(rows), kind="table"))

    if not sections:
        raise IngestionError("DOCX contains no text.")
    return sections, {"warnings": []}


def parse_csv(path: Path) -> tuple[list[Section], dict]:
    """Turn each row into a readable 'Column: value | Column: value' line.

    Raw CSV text embeds poorly; labelled rows keep column meaning attached to values.
    """
    df = None
    for enc in ("utf-8-sig", "latin-1"):
        try:
            df = pd.read_csv(path, dtype=str, keep_default_na=False, encoding=enc)
            break
        except UnicodeDecodeError:
            continue
        except Exception as exc:
            raise IngestionError(f"Could not read CSV: {exc}") from exc
    if df is None:
        raise IngestionError("Could not decode CSV (tried UTF-8 and Latin-1).")
    if df.empty:
        raise IngestionError("CSV has no data rows.")

    df.columns = [str(c).strip() for c in df.columns]
    sections: list[Section] = []
    for _, row in df.iterrows():
        if not any(str(v).strip() for v in row.values):
            continue                                   # skip completely empty rows
        # Keep blank cells visible so the agents can see "no owner" / "no dependency"
        parts = [f"{col}: {str(val).strip() or '(blank)'}" for col, val in row.items()]
        sections.append(Section(text=" | ".join(parts), kind="row"))
    if not sections:
        raise IngestionError("CSV rows are all empty.")
    return sections, {"row_count": len(df), "columns": list(df.columns), "warnings": []}


def parse_text(path: Path) -> tuple[list[Section], dict]:
    raw = path.read_bytes()
    text = None
    for enc in ("utf-8-sig", "utf-16", "latin-1"):
        try:
            text = raw.decode(enc)
            break
        except UnicodeError:
            continue
    if text is None or not text.strip():
        raise IngestionError("Text file is empty or could not be decoded.")
    return [Section(text=text.strip(), kind="text")], {"warnings": []}


PARSERS = {
    ".pdf": ("pdf", parse_pdf),
    ".docx": ("docx", parse_docx),
    ".csv": ("csv", parse_csv),
    ".txt": ("txt", parse_text),
    ".md": ("txt", parse_text),
}
