"""Deterministic project context selection. No generative model calls."""
from collections import Counter
from datetime import date
import json
import math
import re

from app.config import get_settings

QUERY_VERSION = "hybrid"
QUERIES = {
    "scope": [
        "What measurable goal is the project intended to achieve?",
        "The project will deliver these features and requirements.",
        "The next milestone is due on this date.",
        "Who owns each workstream and is responsible for delivery?",
        "The following items are explicitly out of scope.",
        "The launch deadline and acceptance targets are listed below."],
    "risks": [
        "Which risks may delay the launch milestone?",
        "The schedule slipped because a migration failed.",
        "Delivery depends on approval that is still pending.",
        "An owner has not been assigned or is marked TBD.",
        "Tasks are overdue or Not Started near their deadline.",
        "Limited staffing or technical failures threaten delivery."],
    "blockers": [
        "Which work is blocked by an unresolved issue?",
        "Decision pending: the team must choose between alternatives.",
        "Action items: the owner will review this by the deadline.",
        "We are waiting on input before work can resume.",
        "Who committed to follow up after the meeting?",
        "The sprint update lists open issues and next steps."],
    "documentation": [
        "The project will deliver these features for users.",
        "Who uses the product and what must they be able to do?",
        "What are the acceptance criteria and priority?",
        "A delivery risk depends on an external approval.",
        "The owner will follow up by the due date.",
        "Which tasks are blocked or have no owner?"],
}


def kind(filename, text):
    text = text.casefold()
    if filename.lower().endswith(".csv"):
        return "task list" if "task:" in text and ("owner:" in text or "status:" in text) else "table"
    if re.search(r"attendees:|action items:", text):
        return "meeting notes"
    if "requirements specification" in text:
        return "requirements"
    if "proposal" in text:
        return "proposal"
    if re.search("sprint update|progress update", text):
        return "status update"
    return filename.rsplit(".", 1)[-1].lower()


def order(hit):
    md = hit["metadata"]
    return md["filename"], md["chunk_index"]


def tokens(text):
    return re.findall(r"\w+(?:-\d+)*", text.casefold())


def bm25(texts, query):
    docs = [Counter(tokens(text)) for text in texts]
    lengths = [sum(doc.values()) for doc in docs]
    average = sum(lengths) / max(1, len(docs)) or 1
    scores = [0.] * len(docs)
    for token in sorted(set(tokens(query))):
        count = sum(token in doc for doc in docs)
        idf = math.log(1 + (len(docs) - count + .5) / (count + .5))
        for i, doc in enumerate(docs):
            freq = doc[token]
            scores[i] += idf * freq * 2.5 / (freq + 1.5 * (.25 + .75 * lengths[i] / average))
    return scores


def rrf(rankings):
    scores = Counter()
    for ranking in rankings:
        for rank, key in enumerate(ranking, 1):
            scores[key] += 1 / (60 + rank)
    return scores


def task_rows(hit):
    if hit["metadata"].get("source_type") != "csv":
        return []
    rows = []
    for line in hit["text"].splitlines():
        pairs = [field.partition(": ") for field in line.split(" | ")]
        if not all(sep for _, sep, _ in pairs):
            return []
        row = {name.lower(): value for name, _, value in pairs}
        if "task" not in row or not ("owner" in row or "status" in row):
            return []
        rows.append(row)
    return rows


def compact(hit):
    rows = task_rows(hit)
    if not rows or any(list(row) != list(rows[0]) for row in rows):
        return hit["text"]
    return "\n".join(["|".join(rows[0])] + ["|".join(row.values()) for row in rows])


def facts(chunks, today):
    rows = [row for c in chunks for row in task_rows(c)]
    if not rows:
        return {}
    statuses = Counter()
    overdue = unowned = 0
    for row in rows:
        status = row.get("status", "unknown").casefold()
        statuses[status] += 1
        unowned += row.get("owner", "").casefold() in ("", "(blank)", "unassigned", "tbd")
        try:
            due = date.fromisoformat(row.get("due", row.get("due date", "")))
        except ValueError:
            continue
        overdue += due < today and status not in ("done", "completed", "closed")
    return dict(statuses=dict(statuses), overdue=overdue, unowned=unowned)


def select(chunks, scores, budget, mmr=True):
    """Reserve one top-ranked passage per file before spending remaining space."""
    ranked = sorted(chunks, key=lambda h: (-scores[h["chunk_id"]], order(h)))
    best = {}
    for hit in ranked:
        best.setdefault(order(hit)[0], hit)
    chosen = {}
    words = {h["chunk_id"]: len(compact(h).split()) for h in ranked}
    sets = {h["chunk_id"]: set(tokens(h["text"])) for h in ranked}
    peak = max(scores.values(), default=0) or 1

    def add(hit):
        nonlocal budget
        key = hit["chunk_id"]
        if key not in chosen and words[key] <= budget:
            chosen[key] = hit
            budget -= words[key]

    def value(hit):
        key = hit["chunk_id"]
        similarity = max((len(sets[key] & sets[j]) / max(1, len(sets[key] | sets[j]))
                          for j in chosen), default=0) if mmr else 0
        return scores[key] / peak - .35 * similarity

    remaining = sum(words[h["chunk_id"]] for h in best.values())
    for left, hit in zip(range(len(best), 0, -1), best.values()):
        if not budget:
            break
        # If whole best passages cannot fit, reserve an excerpt for each file.
        share = budget // left
        if remaining > budget and words[hit["chunk_id"]] > share:
            size = max(1, share)
            chosen[hit["chunk_id"]] = dict(hit, text=" ".join(hit["text"].split()[:size]), partial=True)
            budget -= size
        else:
            add(hit)
        remaining -= words[hit["chunk_id"]]
    by_order = {order(h): h for h in chunks}
    while budget > 0:
        available = [h for h in ranked if h["chunk_id"] not in chosen and words[h["chunk_id"]] <= budget]
        if not available:
            break
        hit = max(available, key=value)
        add(hit)
        name, idx = order(hit)
        for i in (idx + 1, idx - 1):
            neighbor = by_order.get((name, i))
            if neighbor and neighbor["chunk_id"] not in chosen and words[neighbor["chunk_id"]] <= budget:
                add(neighbor)
                break
    return sorted(chosen.values(), key=order)


def context(kb, queries, k, limit=None):
    cfg = get_settings()
    chunks = kb.store.all_chunks()
    budget = min(limit or cfg.agent_max_context_words, cfg.agent_max_context_words)
    if sum(len(compact(c).split()) for c in chunks) <= min(budget, cfg.agent_full_context_words):
        return sorted(chunks, key=order), chunks
    rankings = []
    local = Counter()
    for query in queries:
        dense = kb.retrieve(query, k)
        rankings.append([h["chunk_id"] for h in dense if h["score"] >= cfg.agent_similarity_floor])
        if cfg.agent_lexical:
            weights = bm25([h["text"] for h in chunks], query)
            indexes = sorted(range(len(weights)), key=lambda i: -weights[i])
            for i, weight in enumerate(weights):
                local[chunks[i]["chunk_id"]] += weight
            rankings.append([chunks[i]["chunk_id"] for i in indexes if weights[i] > 0][:k])
    scores = rrf(rankings)
    # Break ties outside the global top k using within-file lexical relevance.
    for key, weight in local.items():
        scores[key] += weight * 1e-7
    return select(chunks, scores, budget, cfg.agent_mmr), chunks


def format_hits(hits, chunks, include_facts=False, today=None):
    files = sorted({order(h)[0] for h in hits})
    blocks = [f"Documents included: {', '.join(files)}. Chunks shown: {len(hits)} of {len(chunks)}"]
    if include_facts and (data := facts(chunks, today or date.today())):
        blocks.append("Facts computed by code (all indexed task rows): " + json.dumps(data))
    for h in hits:
        name, index = order(h)
        label = h["metadata"].get("document_type") or kind(name, h["text"])
        blocks.append(f"### {name} [{label}] (chunk {index})\n{compact(h)}")
    return "\n\n".join(blocks)


def assistant_queries(search):
    queries = [search]
    if re.search(r"\b(when|date|due|deadline)\b", search, re.I):
        queries.append("The milestone is due on " + search)
    if re.search(r"\b(who|owner)\b", search, re.I):
        queries.append("Who owns, leads or is assigned to " + search)
    return queries
