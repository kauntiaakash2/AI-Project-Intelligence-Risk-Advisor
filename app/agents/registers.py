"""Supplement sampled findings with explicit records from the complete index."""
import re
from itertools import groupby

from app.agents.evidence import locate, norm, overlap
from app.agents.schemas import EvidenceItem
from app.rag.context import order, task_rows


RISK = re.compile(r"#{1,6} (R-?\d+) [—–-] ([^#]{1,130}?) \((High|Medium|Low)\)", re.I)
DECISION = re.compile(r"#{1,6} (PD-?\d+) [—–-] ([^#]{1,130}?) \**Status:\** Pending\b", re.I)
STATUS = re.compile(r"Current status: ([^#]{1,100})", re.I)


def _record(hit, quote, description, **fields):
    item = EvidenceItem(source=order(hit)[0], evidence=quote)
    if locate(item, [hit]):
        return dict(source=item.source, evidence=quote, verified=True, chunk_index=order(hit)[1],
                    description=description, origin="register", **fields)


def _registers(chunks):
    # Follow a risk heading across a chunk boundary, retaining separate verbatim
    # evidence for the title/severity and its open status. Never fuse quotes.
    pending = None
    for hit in chunks:
        text = " ".join(hit["text"].split())
        for row in task_rows(hit):
            if norm(row.get("status", "")) != "blocked":
                continue
            values = list(row.values())
            status = list(row).index("status")
            columns = list(row)
            end = max(status, columns.index("task"), columns.index("task_id") if "task_id" in row else 0)
            quote = "|".join(values[:end + 1])
            if len(quote) > 200 or len(quote) < 20:
                quote = " | ".join(f"{key}: {value}" for key, value in row.items())
            task = row["task"]
            if row.get("task_id"):
                task = row["task_id"] + " — " + task
            yield "blockers", _record(hit, quote, task, status="Blocked")
        if hit["metadata"].get("source_type") == "csv":
            continue
        for match in DECISION.finditer(text):
            yield "pending_decisions", _record(hit, match[0], match[1] + " — " + match[2])
        for part in re.split(r"(?<!#)(?=#{1,6} )", text):
            if part.startswith("#"):
                pending = None
            risk = RISK.match(part)
            if risk:
                pending = _record(hit, risk[0], risk[1] + " — " + risk[2], severity=risk[3].lower())
            status = STATUS.search(part)
            if pending and status:
                if re.match(r"open\b", status[1], re.I) and _record(hit, status[0], "Open"):
                    pending["support"] = [dict(source=order(hit)[0], evidence=status[0].strip())]
                    yield "risks", pending
                pending = None


def include_registers(analysis, chunks):
    """Idempotent for saved snapshots and individual agent responses."""
    for _, group in groupby(sorted(chunks, key=order), key=lambda h: order(h)[0]):
        for section, item in _registers(group):
            agent = "risks" if section == "risks" else "blockers"
            if not item or agent not in analysis:
                continue
            items = analysis[agent].setdefault(section, [])
            name = item["description"].split(" — ", 1)[-1]
            if any(old.get("verified") and (
                    old.get("description") == item["description"] or
                    (old.get("source") == item["source"] and
                     (norm(item["evidence"]) in norm(old.get("evidence", "")) or
                      (not old.get("origin") and overlap(name, old.get("description", "")) >= .85))))
                   for old in items):
                continue
            items.append(item)
    return analysis
