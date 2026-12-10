"""Draft missing project documents using only indexed source material."""
import re

from pydantic import BaseModel

from app.agents.base import BaseAgent, _norm
from app.agents.schemas import DocumentationResult, EvidenceItem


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
        "Every entry must be supported by an exact quote and source filename. Write user stories as "
        "'As a ... I want ... so that ...' only when the role, feature, and benefit are supported. "
        "Acceptance criteria must follow stated requirements; leave them empty if none are stated. "
        "For risks, give a concise impact and mitigation only if stated in the documents; use null "
        "for any impact, mitigation, or owner that is not stated. For action items, use null for unstated owners or dates. "
        "Leave unsupported sections empty and explain them in not_found."
    )
    output_format = """{
  "user_stories": [{"story": "As a ... I want ... so that ...", "acceptance_criteria": [],
                    "evidence": "exact quote", "source": "file.pdf"}],
  "risk_register": [{"risk": "...", "impact": null, "mitigation": null, "owner": null,
                     "evidence": "exact quote", "source": "file.txt"}],
  "action_items": [{"task": "...", "owner": null, "due_date": null, "status": null,
                    "evidence": "exact quote", "source": "file.csv"}],
  "not_found": ["information absent from the documents"]
}"""

    def _verify(self, result: BaseModel, context: str) -> None:
        source_text: dict[str, str] = {}
        for block in re.split(r"(?=^### .+ \(chunk \d+\)\n)", context, flags=re.MULTILINE):
            match = re.match(r"### (.+) \(chunk \d+\)\n", block)
            if match:
                source_text[match.group(1)] = source_text.get(match.group(1), "") + " " + block[match.end():]
        for items in result.__dict__.values():
            if isinstance(items, list):
                for item in items:
                    if isinstance(item, EvidenceItem):
                        quote = _norm(item.evidence)
                        item.verified = len(quote) >= 8 and quote in _norm(source_text.get(item.source, ""))
