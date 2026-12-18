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


def _verified(items: list[dict]) -> list[dict]:
    return [item for item in items if item.get("verified") is True]


def _driver(item: dict) -> dict:
    return {
        "description": item.get("description") or item.get("name") or item.get("task") or "Finding",
        "source": item.get("source", ""),
        "evidence": item.get("evidence", ""),
    }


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
    active_blockers = _verified(blockers.get("blockers", []))
    pending_decisions = _verified(blockers.get("pending_decisions", []))
    warnings = []
    missing = []
    incomplete = False
    for agent, keys, label in (("risks", ("risks",), "risks"),
                               ("blockers", ("blockers", "pending_decisions"), "blockers or pending decisions")):
        section = analysis.get(agent, {})
        items = [item for key in keys for item in section.get(key, [])]
        rejected = len(items) - len(_verified(items))
        coverage = section.get("coverage", {})
        if rejected:
            incomplete = True
            warnings.append(f"{rejected} unverified {label} excluded from scoring.")
        if coverage.get("chunks_shown", 0) < coverage.get("chunks_total", 0) or any(
                note.startswith("Partial coverage:") for note in section.get("not_found", [])):
            incomplete = True
            warnings.append(f"The {agent} agent saw only part of the project.")
        if not _verified(items):
            missing.append(label)
    if missing:
        warnings.append("No verified " + " or ".join(missing) + ". This does not establish a clear delivery path.")
    common = {
        "warnings": warnings,
        "industry": selected,
        "industry_label": profile["label"],
        "industry_detection": "manual" if industry != "auto" else "verified document evidence",
        "industry_evidence": industry_evidence,
        "comparison_note": "Targets are internal planning thresholds, not measured industry peers.",
    }
    if not covered:
        return {**common, "status": "insufficient_evidence", "score": None,
                "industry_score": None, "industry_target": None, "dimensions": None,
                "method": "No verified scope evidence; project health cannot be scored."}

    # Keep partial legacy estimates for older snapshots without coverage metadata.
    # Never award a perfect score by default, or score missing sections on monitored runs.
    monitored = any("coverage" in analysis.get(key, {}) for key in ("risks", "blockers"))
    if missing and (monitored or incomplete or len(covered) == len(scope_fields)):
        return {**common, "status": "insufficient_evidence", "score": None,
                "industry_score": None, "industry_target": None, "dimensions": None,
                "method": "Insufficient delivery evidence. Review the source files and agent findings before scoring."}

    scope_score = 25 * len(covered)
    penalties = {"high": 30, "medium": 15, "low": 5}
    timeline_score = max(0, 100 - sum(penalties.get(r.get("severity"), 15) for r in risks))
    blocker_score = max(0, 100 - 25 * len(active_blockers) - 10 * len(pending_decisions))
    scores = (scope_score, timeline_score, blocker_score)
    dimensions = {
        "scope_clarity": {"score": scope_score, "verified_fields": covered,
                          "drivers": [_driver(item) for field in scope_fields
                                      for item in _verified(scope.get(field, []))]},
        "timeline_risk": {"score": timeline_score, "verified_risks": len(risks),
                          "severity_counts": {level: sum(r.get("severity") == level for r in risks)
                                              for level in ("high", "medium", "low")},
                          "drivers": [{**_driver(item), "severity": item.get("severity", "medium")}
                                      for item in risks]},
        "blockers": {"score": blocker_score, "verified_blockers": len(active_blockers),
                     "verified_pending_decisions": len(pending_decisions),
                     "drivers": [_driver(item) for item in active_blockers + pending_decisions]},
    }
    for index, key in enumerate(DIMENSION_KEYS):
        dimensions[key]["weight"] = profile["weights"][index]
        dimensions[key]["target"] = profile["targets"][index]
        dimensions[key]["gap"] = scores[index] - profile["targets"][index]

    return {
        **common, "status": "scored", "score": round(sum(scores) / 3),
        "industry_score": round(sum(score * weight for score, weight in zip(scores, profile["weights"]))),
        "industry_target": round(sum(target * weight for target, weight in
                                     zip(profile["targets"], profile["weights"]))),
        "dimensions": dimensions,
        "method": ("General score is the equal average of three 0-100 dimensions. Scope awards 25 "
                   "points per verified goals, milestones, deliverables and responsibilities section. "
                   "Timeline starts at 100 and subtracts 30/15/5 per verified high/medium/low risk. "
                   "Blockers start at 100 and subtract 25 per verified blocker and 10 per verified "
                   "pending decision. The industry score weights those same dimensions using the selected "
                   "planning profile. This is a heuristic based on retrieved evidence, not a delivery prediction."),
    }
