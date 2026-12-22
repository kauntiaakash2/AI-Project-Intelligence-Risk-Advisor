"""Transparent project health heuristic based on verified agent findings."""
from __future__ import annotations

import re


# Planning targets authored for this app; these are not measured peer benchmarks.
INDUSTRY_PROFILES = {
    "general": {"label": "General project", "weights": (1 / 3, 1 / 3, 1 / 3),
                "targets": (75, 75, 75), "terms": ()},
    "software": {"label": "Software product", "weights": (0.30, 0.40, 0.30),
                 "targets": (80, 80, 75),
                 "terms": ("software", "api", "deployment", "frontend", "backend", "codebase")},
    "education": {"label": "Education", "weights": (0.40, 0.30, 0.30),
                  "targets": (85, 75, 75),
                  "terms": ("student", "university", "campus", "school", "teacher", "faculty")},
    "healthcare": {"label": "Healthcare", "weights": (0.35, 0.25, 0.40),
                   "targets": (90, 80, 85),
                   "terms": ("patient", "clinic", "hospital", "clinical", "care team", "medical")},
    "finance": {"label": "Financial services", "weights": (0.35, 0.30, 0.35),
                "targets": (85, 80, 85),
                "terms": ("bank", "banking", "fintech", "trading", "loan", "transaction")},
    "commerce": {"label": "Commerce", "weights": (0.30, 0.40, 0.30),
                 "targets": (80, 85, 75),
                 "terms": ("retail", "storefront", "checkout", "inventory", "orders", "ecommerce")},
}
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


def _industry(analysis: dict, requested: str) -> tuple[str, list[dict]]:
    if requested != "auto":
        if requested not in INDUSTRY_PROFILES:
            raise ValueError(f"Unknown industry '{requested}'. Choose from: auto, {', '.join(INDUSTRY_PROFILES)}")
        return requested, []

    findings = []
    for section in analysis.values():
        if isinstance(section, dict):
            for items in section.values():
                if isinstance(items, list):
                    findings.extend(_verified([item for item in items if isinstance(item, dict)]))
    matches = {}
    for industry, profile in INDUSTRY_PROFILES.items():
        if industry == "general":
            continue
        matching = []
        for item in findings:
            text = " ".join(str(item.get(key, "")) for key in
                            ("description", "name", "task", "role_or_task", "evidence")).lower()
            if any(re.search(rf"\b{re.escape(term)}\b", text) for term in profile["terms"]):
                matching.append(item)
        matches[industry] = matching
    selected = max(matches, key=lambda name: len(matches[name]))
    return (selected, [_driver(item) for item in matches[selected][:3]]) if matches[selected] else ("general", [])


def score_project_health(analysis: dict, industry: str = "auto") -> dict:
    """Score observed scope, risks and blockers against an explicit sector rubric."""
    selected, industry_evidence = _industry(analysis, industry)
    profile = INDUSTRY_PROFILES[selected]
    scope = analysis.get("scope", {})
    risks = _verified(analysis.get("risks", {}).get("risks", []))
    blockers = analysis.get("blockers", {})
    scope_fields = ("goals", "milestones", "deliverables", "responsibilities")
    covered = [field for field in scope_fields if _verified(scope.get(field, []))]
    common = {
        "industry": selected,
        "industry_label": profile["label"],
        "industry_detection": "manual" if industry != "auto" else "verified document evidence",
        "industry_evidence": industry_evidence,
        "comparison_note": "Targets are internal planning thresholds, not measured industry peers.",
    }
    if not covered:
        return {**common, "status": "insufficient_evidence", "score": None,
                "industry_score": None, "industry_target": None, "dimensions": None, "confidence": "low",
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
    for index, key in enumerate(DIMENSION_KEYS):
        dimension = dimensions[key]
        if dimension["status"] != "scored":
            dimension["score"] = None
        dimension["weight"] = profile["weights"][index]
        dimension["target"] = profile["targets"][index]
        dimension["gap"] = None if dimension["score"] is None else dimension["score"] - dimension["target"]

    confidence = min((dimensions[key]["confidence"] for key in DIMENSION_KEYS), key=CONFIDENCE.index)
    missing = [f"{DIMENSION_LABELS[key]}: {dimensions[key]['reason']}" for key in DIMENSION_KEYS
               if dimensions[key]["score"] is None]
    if missing:
        return {**common, "status": "insufficient_evidence", "score": None, "industry_score": None,
                "industry_target": None, "dimensions": dimensions, "confidence": confidence,
                "method": "Project health cannot be scored yet. " + " ".join(missing)}

    scores = [dimensions[key]["score"] for key in DIMENSION_KEYS]
    return {
        **common, "status": "scored", "score": round(sum(scores) / 3), "confidence": confidence,
        "industry_score": round(sum(score * weight for score, weight in zip(scores, profile["weights"]))),
        "industry_target": round(sum(target * weight for target, weight in
                                     zip(profile["targets"], profile["weights"]))),
        "dimensions": dimensions,
        "method": ("General score is the equal average of three 0-100 dimensions. Scope awards 25 "
                   "points per verified goals, milestones, deliverables and responsibilities section. "
                   "Timeline starts at 100 and subtracts 30/15/5 per verified high/medium/low risk, "
                   "leaving out scope and technical risks. "
                   "Blockers start at 100 and subtract 25 per verified blocker and 10 per verified "
                   "pending decision. A dimension has no score when its agent did not run, when none of its "
                   "findings could be verified, or when it found nothing after reading only part of the "
                   "documents. The industry score weights those same dimensions using the selected "
                   "planning profile. This is a heuristic based on retrieved evidence, not a delivery prediction."),
    }
