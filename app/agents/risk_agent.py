import json

from app.agents.base import BaseAgent
from app.agents.schemas import RiskResult, ScopeResult


class RiskAgent(BaseAgent):
    name = "risks"
    result_model = RiskResult
    queries = [
        "deadline due date schedule",
        "delay delayed behind schedule slipped",
        "depends on dependency prerequisite waiting for approval",
        "not started unassigned no owner",
        "risk concern issue problem failed",
        "resource availability capacity workload",
    ]
    task = ("Identify risks to on-time delivery that are supported by the documents: schedule risks "
            "(late or overdue work compared with today's date), dependency gaps (work that depends on "
            "something unapproved, unassigned or unscheduled), resource gaps (work with no owner) and "
            "delivery challenges. For each, state the likely delivery impact (forecast) and one practical "
            "mitigation. State whether a dated milestone is affected, who owns the work, and its status. Severity is advisory.")
    output_format = """{
  "risks": [{
    "description": "...",
    "affects_dated_milestone": null, "has_owner": null, "owner": null, "status": null, "due_date": null,
    "category": "schedule | dependency | resource | scope | technical | other",
    "severity": "high | medium | low",
    "forecast": "likely impact if not addressed",
    "suggested_mitigation": "...",
    "evidence": "exact quote", "source": "file.csv"
  }],
  "not_found": ["..."]
}"""

    def __init__(self, *args, scope: ScopeResult | None = None, **kwargs):
        super().__init__(*args, **kwargs)
        self.scope = scope

    def extra_context(self) -> str:
        if not self.scope:
            return ""
        brief = {
            "milestones": [m.model_dump(include={"name", "due_date"}) for m in self.scope.milestones],
            "responsibilities": [r.model_dump(include={"person", "role_or_task"}) for r in self.scope.responsibilities],
        }
        limited = {}
        for key, rows in brief.items():
            limited[key] = []
            for row in rows:
                if len(json.dumps(limited).split()) + len(json.dumps(row).split()) > 300:
                    break
                limited[key].append(row)
        return ("Scope summary extracted earlier (use it for context only; evidence must still be quoted "
                f"from the documents):\n{json.dumps(limited, ensure_ascii=False)}")
