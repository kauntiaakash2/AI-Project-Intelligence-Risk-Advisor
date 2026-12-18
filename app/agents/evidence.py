"""Ground fields in a single cited chunk and compute factual labels."""
import re
from datetime import date, datetime

from app.agents.schemas import EvidenceItem, Risk
from app.rag.context import compact, task_rows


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
    if item.verified and not item.due_date and "due_date" not in item.field_unverified and (due := re.search(r"\b\d{4}-\d{2}-\d{2}\b", text)):
        if "due" in text or "|" in text:
            item.due_date_iso = iso(due.group())
            item.due_date = item.due_date_iso
    closed = norm(item.status or "") in ("done", "completed", "closed")
    item.overdue = bool(item.verified and item.due_date_iso and date.fromisoformat(item.due_date_iso) < today
                        and not closed and not re.search(r"\b(done|completed|closed)\b", text))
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
            if hit and task_rows(hit):
                # Avoid taking a different task's owner or due date from the same table.
                quote = norm(item.evidence)
                for raw, table in zip(hit["text"].splitlines(), compact(hit).splitlines()[1:]):
                    if quote in norm(raw) or quote in norm(table):
                        text = norm(raw)
                        break
            for field in ("owner", "person", "due_date", "needs_input_from", "status"):
                value = getattr(item, field, None)
                if value is not None and (not value.strip() or not re.search(
                        r"(?<!\w)" + re.escape(norm(value)) + r"(?!\w)", text)):
                    setattr(item, field, None)
                    item.field_unverified.append(field)
            item.due_date_iso = iso(getattr(item, "due_date", None))
            if isinstance(item, Risk):
                classify_risk(item, today)


def tokens(text):
    return set(re.findall(r"\w+", norm(text)))


def overlap(left, right):
    a, b = tokens(left), tokens(right)
    return len(a & b) / max(1, len(a | b))


def title(item):
    return next((item.get(k) for k in ("task", "story", "risk", "person", "name", "description")
                 if item.get(k)), "")


def same_issue(a, b):
    if a.get("conflict") or b.get("conflict"):
        return False
    if a.get("owner") and b.get("owner") and a["owner"] != b["owner"]:
        return False
    if a.get("due_date") and b.get("due_date") and a["due_date"] != b["due_date"]:
        return False
    return (overlap(title(a), title(b)) >= .85 or
            (a["source"] == b["source"] and norm(a["evidence"]) == norm(b["evidence"])))


def consolidate(analysis):
    """Apply precedence across completed agent results without mutating saved snapshots."""
    seen = []
    for agent, key in (("blockers", "blockers"), ("blockers", "pending_decisions"),
                       ("blockers", "action_items"), ("risks", "risks")):
        group = analysis.get(agent, {})
        if key not in group:
            continue
        group[key] = [row for row in group[key] if not row["verified"] or
                      not any(same_issue(previous, row) for previous in seen)]
        seen.extend(row for row in group[key] if row["verified"])
    return analysis


def canonicalize(result):
    def key(item):
        return not item.verified, item.source, item.chunk_index or 0, norm(title(item.model_dump())), item.evidence

    for section, items in vars(result).items():
        if not isinstance(items, list) or not items or not isinstance(items[0], EvidenceItem):
            continue
        kept = []
        for item in sorted(items, key=lambda i: (not i.verified, -len(i.evidence), key(i), str(i))):
            if section == "responsibilities":
                item.support = []
            name = title(item.model_dump())
            match = next((other for other in kept if other.verified == item.verified
                          and overlap(name, title(other.model_dump())) >= .85), None)
            if not match or (not item.verified and item.source != match.source):
                kept.append(item)
                continue
            for attr in ("due_date", "owner"):
                a, b = getattr(item, attr, None), getattr(match, attr, None)
                if a and b and norm(a) != norm(b):
                    item.conflict = match.conflict = True
            if (item.conflict or match.conflict) and key(item) != key(match):
                kept.append(item)
            elif section == "responsibilities" and item.verified and item.person and (
                    norm(item.role_or_task) != norm(match.role_or_task)):
                match.role_or_task += "; " + item.role_or_task
                match.support.append({"source": item.source, "evidence": item.evidence})
        items[:] = sorted(kept, key=key)
