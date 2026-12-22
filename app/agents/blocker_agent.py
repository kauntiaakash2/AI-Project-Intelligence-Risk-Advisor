from app.agents.base import BaseAgent, _norm
from app.agents.schemas import Blocker, BlockerResult
from app.agents.task_rows import TaskRow, mentions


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

    def add_rule_findings(self, result: BlockerResult, rows: list[TaskRow]) -> None:
        # Large task lists tempt the model to list every row. Keep only rows that need attention.
        routine = [r for r in rows if not (r.blocked or r.unowned or r.overdue(self.today))]
        result.action_items = [item for item in result.action_items if not any(
            item.source == r.source and len(item.evidence) >= 8 and _norm(item.evidence) in _norm(r.text)
            for r in routine)]
        found = list(result.blockers)
        result.blockers += [
            Blocker(description=f"{row.name} is marked as blocked in the task list.",
                    affected_work=row.name, owner=row.stated_owner,
                    evidence=row.text, source=row.source, verified=True, origin="rule")
            for row in rows if row.blocked and not mentions(found, row)]
