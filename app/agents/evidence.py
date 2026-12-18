"""Ground fields in a single cited chunk and compute factual labels."""
import re
from datetime import date, datetime

from app.agents.schemas import EvidenceItem, Risk
from app.rag.context import compact


def norm(text):
    return " ".join(text.casefold().split())


def locate(item, hits):
    quote = norm(item.evidence)
    if 20 <= len(quote) <= 200:
        for hit in hits:
            if hit["metadata"]["filename"] == item.source and (
                    quote in norm(hit["text"]) or quote in norm(compact(hit))):
                return hit


def iso(value):
    if value:
        for fmt in ("%Y-%m-%d", "%d %B %Y", "%d %b %Y", "%B %d %Y", "%b %d %Y"):
            try:
                return datetime.strptime(value.replace(",", ""), fmt).date().isoformat()
            except ValueError:
                continue


def classify_risk(item, today):
    item.suggested_severity = item.severity
    text = norm(item.evidence)
    item.overdue = bool(item.verified and item.due_date_iso and date.fromisoformat(item.due_date_iso) < today
                        and not re.search(r"\b(done|completed|closed)\b", text))
    item.has_owner = bool(item.owner)
    dated = bool(re.search(r"\b(milestone|launch|deadline|release)\b", text) and
                 (item.due_date_iso or re.search(r"\d{4}-\d\d-\d\d|\d+ (jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)", text)))
    item.affects_dated_milestone = dated
    rules = (("dependency", r"depend|approval|prerequisite|waiting"),
             ("resource", r"unassigned|no owner|capacity|staff|owner: \(blank\)|\|\(blank\)\|"),
             ("technical", r"fail|defect|error|migration"),
             ("schedule", r"delay|late|overdue|deadline|slip"),
             ("scope", r"scope|requirement"))
    item.category = next((key for key, pattern in rules if re.search(pattern, text)), "other")
    item.severity = ("high" if item.overdue or dated else
                     "medium" if item.category != "other" or not item.verified else "low")


def verify(result, hits, today):
    for items in vars(result).values():
        if not isinstance(items, list):
            continue
        for item in items:
            if not isinstance(item, EvidenceItem):
                continue
            hit = locate(item, hits)
            item.verified = hit is not None
            item.chunk_index = hit["metadata"]["chunk_index"] if hit else None
            item.field_unverified = []
            item.drafted = False
            item.drafted_fields = []
            text = norm(hit["text"]) if hit else ""
            for field in ("owner", "person", "due_date", "needs_input_from", "status"):
                value = getattr(item, field, None)
                if value is not None and (not value.strip() or not re.search(
                        r"(?<!\w)" + re.escape(norm(value)) + r"(?!\w)", text)):
                    setattr(item, field, None)
                    item.field_unverified.append(field)
            item.due_date_iso = iso(getattr(item, "due_date", None))
            if isinstance(item, Risk):
                classify_risk(item, today)
