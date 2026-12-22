"""Draft missing project documents using only indexed source material."""

from app.agents.base import BaseAgent
from app.agents.schemas import DocumentationResult


class DocumentationAgent(BaseAgent):
    name = "documentation"
    result_model = DocumentationResult
    queries = [
        "features requirements users deliverables acceptance criteria",
        "risks blockers delays dependencies mitigation owners",
        "action items next steps tasks owners due dates",
    ]
    task = (
        "Draft user stories, a risk register, and an action item list from the project documents. "
        "Every entry must be supported by an exact quote and source filename. Write one user story for each "
        "distinct feature or requirement stated for the product, as 'As a <role>, I want <feature> so that "
        "<benefit>'. Use the role the documents name, or 'user' if none is named. Leave out 'so that' when "
        "no benefit is stated; never invent one. List every distinct delivery risk, blocker and piece of "
        "unowned or overdue work in the risk register. "
        "Acceptance criteria must follow stated requirements; leave them empty if none are stated. "
        "For risks, give a concise impact and mitigation only if stated in the documents; use null "
        "for any impact, mitigation, or owner that is not stated. For action items, use null for unstated owners or dates. "
        "Leave unsupported sections empty and explain them in not_found."
    )
    output_format = """{
  "user_stories": [{"story": "As a ..., I want ...", "acceptance_criteria": [],
                    "evidence": "exact quote", "source": "file.pdf"}],
  "risk_register": [{"risk": "...", "impact": null, "mitigation": null, "owner": null,
                     "evidence": "exact quote", "source": "file.txt"}],
  "action_items": [{"task": "...", "owner": null, "due_date": null, "status": null,
                    "evidence": "exact quote", "source": "file.csv"}],
  "not_found": ["information absent from the documents"]
}"""
