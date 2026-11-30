from app.agents.base import BaseAgent
from app.agents.schemas import ScopeResult


class ScopeAgent(BaseAgent):
    name = "scope"
    result_model = ScopeResult
    queries = [
        "project goal objective purpose",
        "scope in scope out of scope not included",
        "milestone due date deadline timeline schedule",
        "deliverables features requirements",
        "team roles responsibilities owner lead",
    ]
    task = ("Extract the project's goals (include any measurable target, such as a number of users or a "
            "launch date), milestones with their dates, deliverables (the features or outputs the project "
            "will produce, including any list of features in a scope section), explicitly out-of-scope "
            "items, and who is responsible for what. In responsibilities, return ONE entry per person: "
            "combine everything they own into role_or_task and quote one supporting sentence.")
    output_format = """{
  "goals": [{"description": "...", "evidence": "exact quote", "source": "file.pdf"}],
  "milestones": [{"name": "...", "due_date": "as written or null", "evidence": "...", "source": "..."}],
  "deliverables": [{"name": "...", "description": "... or null", "evidence": "...", "source": "..."}],
  "out_of_scope": [{"description": "...", "evidence": "...", "source": "..."}],
  "responsibilities": [{"person": "...", "role_or_task": "...", "evidence": "...", "source": "..."}],
  "not_found": ["things that were not stated, e.g. 'no deliverables listed'"]
}"""
