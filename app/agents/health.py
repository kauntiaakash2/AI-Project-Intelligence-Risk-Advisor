"""Transparent project health heuristic based on verified Milestone 2 findings."""
from __future__ import annotations


def _verified(items: list[dict]) -> list[dict]:
    return [item for item in items if item.get("verified") is True]


def score_project_health(analysis: dict) -> dict:
    """Score observed scope, schedule risks and blockers; avoid scoring empty evidence."""
    scope = analysis.get("scope", {})
    risks = _verified(analysis.get("risks", {}).get("risks", []))
    blockers = analysis.get("blockers", {})
    scope_fields = ("goals", "milestones", "deliverables", "responsibilities")
    covered = [field for field in scope_fields if _verified(scope.get(field, []))]
    if not covered:
        return {
            "status": "insufficient_evidence",
            "score": None,
            "dimensions": None,
            "method": "No verified scope evidence; project health cannot be scored.",
        }

    scope_score = 25 * len(covered)
    weights = {"high": 30, "medium": 15, "low": 5}
    timeline_score = max(0, 100 - sum(weights.get(r.get("severity"), 15) for r in risks))
    active_blockers = _verified(blockers.get("blockers", []))
    pending_decisions = _verified(blockers.get("pending_decisions", []))
    blocker_score = max(0, 100 - 25 * len(active_blockers) - 10 * len(pending_decisions))
    dimensions = {
        "scope_clarity": {"score": scope_score, "verified_fields": covered},
        "timeline_risk": {"score": timeline_score, "verified_risks": len(risks)},
        "blockers": {"score": blocker_score, "verified_blockers": len(active_blockers),
                     "verified_pending_decisions": len(pending_decisions)},
    }
    return {
        "status": "scored",
        "score": round((scope_score + timeline_score + blocker_score) / 3),
        "dimensions": dimensions,
        "method": ("Equal average of three 0-100 dimensions. Scope awards 25 points per verified "
                   "goals, milestones, deliverables and responsibilities section. Timeline starts at 100 "
                   "and subtracts 30/15/5 per verified high/medium/low risk. Blockers start at 100 "
                   "and subtract 25 per verified blocker and 10 per verified pending decision. "
                   "This is a heuristic based on retrieved evidence, not a delivery prediction."),
    }
