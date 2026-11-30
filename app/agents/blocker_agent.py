from app.agents.base import BaseAgent
from app.agents.schemas import BlockerResult


class BlockerAgent(BaseAgent):
    name = "blockers"
    result_model = BlockerResult
    queries = [
        "action items to do follow up will",
        "blocked blocker waiting on stuck",
        "decision pending needs input approval",
        "open issue unresolved unassigned",
        "progress update status report",
    ]
    task = ("From meeting notes and progress updates, extract (a) action items with owner and due date "
            "when stated, (b) blockers and unresolved issues that stop or slow work, and (c) decisions that "
            "are still pending and who must provide input. Use null for owner or date that is not stated. "
            "Action items are commitments made in meeting notes or updates. Do not turn every row of a task "
            "list into an action item: include a task-list row only if its status is not Done and it clearly "
            "needs action.")
    output_format = """{
  "action_items": [{"task": "...", "owner": "name or null", "due_date": "as written or null",
                    "status": "open | in progress | done | null", "evidence": "exact quote", "source": "file.txt"}],
  "blockers": [{"description": "...", "affected_work": "... or null", "owner": "... or null",
                "evidence": "...", "source": "..."}],
  "pending_decisions": [{"description": "...", "needs_input_from": "... or null",
                         "evidence": "...", "source": "..."}],
  "not_found": ["..."]
}"""
