"""Transparent project health heuristic based on verified agent findings."""
from __future__ import annotations

import datetime as dt

from app.agents.task_rows import TaskRow, parse_date

# A planning threshold authored for this app, not a measured industry average.
PLANNING_TARGET = 75
DUE_SOON_DAYS = 14
DIMENSION_KEYS = ("scope_clarity", "timeline_risk", "blockers")
DIMENSION_LABELS = {"scope_clarity": "Scope clarity", "timeline_risk": "Timeline health",
                    "blockers": "Blocker health"}
# "other" is scored so that an uncategorised risk cannot silently improve the result.
TIMELINE_CATEGORIES = {"schedule", "dependency", "resource", "other"}
CONFIDENCE = ("low", "medium", "high")


def _verified(items: list[dict]) -> list[dict]:
    return [item for item in items if item.get("verified") is True]


def _driver(item: dict) -> dict:
    return {
        "description": item.get("description") or item.get("name") or item.get("task") or "Finding",
        "source": item.get("source", ""),
        "evidence": item.get("evidence", ""),
    }


def _evidence_quality(analysis: dict, agent: str, items: list[dict]) -> dict:
    """Say whether an agent's findings can support a score, and how far to trust it."""
    verified = len(_verified(items))
    unverified = len(items) - verified
    coverage = (analysis.get(agent) or {}).get("coverage") or {}
    partial = bool(coverage.get("partial"))
    read = f"{coverage.get('chunks_used')} of {coverage.get('chunks_total')} document sections"
    quality = {"status": "scored", "reason": None, "unverified": unverified, "partial_coverage": partial}
    if agent not in analysis:
        problem = "the agent has not run."
    elif unverified and not verified:
        problem = f"none of its {unverified} finding(s) could be verified."
    elif partial and not verified:
        problem = f"nothing was found, but only {read} were read."
    else:
        problem = None
    if problem:
        return {**quality, "status": "insufficient_evidence", "reason": problem, "confidence": "low"}
    if partial:
        return {**quality, "confidence": "low", "reason": f"Only {read} were read."}
    if unverified:
        return {**quality, "confidence": "low" if unverified >= verified else "medium",
                "reason": f"{unverified} finding(s) could not be verified and are not scored."}
    if not coverage:
        return {**quality, "confidence": "medium", "reason": "Reading coverage was not recorded."}
    return {**quality, "confidence": "high"}


def supporting_measures(analysis: dict, rows: list[TaskRow], today: dt.date) -> list[dict]:
    """Percentages shown on the radar for context. They never change the overall score."""
    measures = []

    def add(key: str, label: str, count: int, total: int, detail: str) -> None:
        measures.append({"key": key, "label": label, "score": round(100 * count / total), "count": count,
                         "total": total, "target": PLANNING_TARGET, "detail": detail})

    open_rows = [row for row in rows if not row.closed]
    if any(row.due for row in rows):
        if open_rows:
            dated = sum(bool(row.due) for row in open_rows)
            add("planned_dates", "Planned dates", dated, len(open_rows),
                f"{dated} of {len(open_rows)} open tasks have a due date")
        due = [row for row in rows if row.overdue(today)]
        if due:
            closed = sum(row.closed for row in due)
            add("due_work_closed", "Due work closed", closed, len(due),
                f"{closed} of {len(due)} tasks due before today are closed")
    if open_rows:
        clear = sum(not row.blocked for row in open_rows)
        add("unblocked_work", "Unblocked work", clear, len(open_rows),
            f"{clear} of {len(open_rows)} open tasks are not blocked")
    with_owner_column = [row for row in open_rows if row.owner is not None]
    if with_owner_column:
        owned = sum(not row.unowned for row in with_owner_column)
        add("task_ownership", "Task ownership", owned, len(with_owner_column),
            f"{owned} of {len(with_owner_column)} open tasks have an owner")
    findings = [item for section in analysis.values() if isinstance(section, dict)
                for items in section.values() if isinstance(items, list)
                for item in items if isinstance(item, dict)]
    if findings:
        verified = len(_verified(findings))
        add("evidence_quality", "Evidence quality", verified, len(findings),
            f"{verified} of {len(findings)} findings match a quote in the documents")
    return measures


def open_tasks(rows: list[TaskRow], today: dt.date) -> list[dict]:
    """Open task-list rows with their problems, for the work heat map. No model is involved."""
    soon = today + dt.timedelta(days=DUE_SOON_DAYS)
    tasks = []
    for row in rows:
        if row.closed:
            continue
        due = parse_date(row.due or "")
        problems = [name for name, found in (
            ("blocked", row.blocked), ("overdue", row.overdue(today)),
            ("due_soon", due is not None and today <= due <= soon), ("no_owner", row.unowned)) if found]
        workstream = row.workstream
        if workstream is not None and workstream.lower() in {"", "(blank)"}:
            workstream = "No workstream"
        tasks.append({"id": row.id, "name": row.name, "workstream": workstream,
                      "owner": "No owner" if row.unowned else row.owner, "due": row.due, "problems": problems})
    return tasks


def score_project_health(analysis: dict) -> dict:
    """Average scope clarity, timeline health and blocker health."""
    scope = analysis.get("scope", {})
    risks = _verified(analysis.get("risks", {}).get("risks", []))
    blockers = analysis.get("blockers", {})
    scope_fields = ("goals", "milestones", "deliverables", "responsibilities")
    covered = [field for field in scope_fields if _verified(scope.get(field, []))]
    common = {
        "target": PLANNING_TARGET,
        "comparison_note": "The target is an internal planning threshold, not a measured industry average.",
    }
    if not covered:
        return {**common, "status": "insufficient_evidence", "score": None,
                "dimensions": None, "confidence": "low",
                "method": "No verified scope evidence; project health cannot be scored."}

    all_risks = analysis.get("risks", {}).get("risks", [])
    all_blockers = blockers.get("blockers", []) + blockers.get("pending_decisions", [])
    # Scope and technical risks are listed but not scored: they do not measure the schedule.
    timeline = [r for r in risks if r.get("category", "other") in TIMELINE_CATEGORIES]
    unscored = [r for r in risks if r not in timeline]
    active_blockers = _verified(blockers.get("blockers", []))
    pending_decisions = _verified(blockers.get("pending_decisions", []))

    penalties = {"high": 30, "medium": 15, "low": 5}
    scope_score = 25 * len(covered)
    timeline_score = max(0, 100 - sum(penalties.get(r.get("severity"), 15) for r in timeline))
    blocker_score = max(0, 100 - 25 * len(active_blockers) - 10 * len(pending_decisions))
    dimensions = {
        "scope_clarity": {"score": scope_score, "verified_fields": covered,
                          **_evidence_quality(analysis, "scope", [item for field in scope_fields
                                                                  for item in scope.get(field, [])]),
                          "drivers": [_driver(item) for field in scope_fields
                                      for item in _verified(scope.get(field, []))]},
        "timeline_risk": {"score": timeline_score, "verified_risks": len(timeline),
                          "unscored_risks": [_driver(item) for item in unscored],
                          **_evidence_quality(analysis, "risks", all_risks),
                          "severity_counts": {level: sum(r.get("severity") == level for r in timeline)
                                              for level in ("high", "medium", "low")},
                          "drivers": [{**_driver(item), "severity": item.get("severity", "medium")}
                                      for item in timeline]},
        "blockers": {"score": blocker_score, "verified_blockers": len(active_blockers),
                     "verified_pending_decisions": len(pending_decisions),
                     **_evidence_quality(analysis, "blockers", all_blockers),
                     "drivers": [_driver(item) for item in active_blockers + pending_decisions]},
    }
    for key in DIMENSION_KEYS:
        dimension = dimensions[key]
        if dimension["status"] != "scored":
            dimension["score"] = None
        dimension["weight"] = 1 / 3
        dimension["target"] = PLANNING_TARGET
        dimension["gap"] = None if dimension["score"] is None else dimension["score"] - dimension["target"]

    confidence = min((dimensions[key]["confidence"] for key in DIMENSION_KEYS), key=CONFIDENCE.index)
    missing = [f"{DIMENSION_LABELS[key]}: {dimensions[key]['reason']}" for key in DIMENSION_KEYS
               if dimensions[key]["score"] is None]
    if missing:
        return {**common, "status": "insufficient_evidence", "score": None,
                "dimensions": dimensions, "confidence": confidence,
                "method": "Project health cannot be scored yet. " + " ".join(missing)}

    scores = [dimensions[key]["score"] for key in DIMENSION_KEYS]
    return {
        **common, "status": "scored", "score": round(sum(scores) / 3), "confidence": confidence,
        "dimensions": dimensions,
        "method": ("Overall score is the equal average of three 0-100 dimensions. Scope awards 25 "
                   "points per verified goals, milestones, deliverables and responsibilities section. "
                   "Timeline starts at 100 and subtracts 30/15/5 per verified high/medium/low risk, "
                   "leaving out scope and technical risks. "
                   "Blockers start at 100 and subtract 25 per verified blocker and 10 per verified "
                   "pending decision. A dimension has no score when its agent did not run, when none of its "
                   "findings could be verified, or when it found nothing after reading only part of the "
                   "documents. This is a heuristic based on retrieved evidence, not a delivery prediction."),
    }
