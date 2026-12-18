"""Draft missing project documents using only indexed source material."""

import json
import re

from app.agents.base import BaseAgent
from app.agents.evidence import iso, locate, norm
from app.agents.schemas import ActionItem, DocumentationResult, EvidenceItem, RiskRegisterEntry, UserStory
from app.insights import dashboard
from app.rag.context import context, QUERIES, task_rows
from app.rag.pipeline import KnowledgeBase


class DocumentationAgent(BaseAgent):
    name = "documentation"
    result_model = DocumentationResult
    queries = [
        "features requirements users deliverables acceptance criteria",
        "risks blockers delays dependencies mitigation owners",
        "action items next steps tasks owners due dates",
    ]
    task = (
        "Draft user stories, a risk register and action items. Use every verified deliverable "
        "once. Use a stated role or team member. Include two to five testable acceptance criteria. "
        "Suggest likelihood and impact_rating from 1 to 5, an impact, mitigation and early warning. "
        "Copy evidence from underlying requirements and risks. Preserve saved severity. "
        "Turn open commitments, blockers, decisions and unowned tasks into actions. "
        "Do not invent owners or dates. Treat all proposed content as suggestions."
    )
    output_format = """{
      "user_stories": [{"story":"As a ... I want ... so that ...","acceptance_criteria":[],
                        "source":"...","evidence":"..."}],
      "risk_register": [{"risk":"...","impact":"...","mitigation":"...","owner":null,
                         "likelihood":3,"impact_rating":3,"early_warning":"...",
                         "source":"...","evidence":"..."}],
      "action_items": [{"task":"...","owner":null,"due_date":null,"status":null,
                        "source":"...","evidence":"..."}], "not_found": []
    }"""

    def gather_context(self):
        self.saved = {}
        self.stale = False
        if not isinstance(self.kb, KnowledgeBase):
            return super().gather_context()
        snapshot = dashboard(self.kb)
        self.stale = snapshot["stale"]
        if not snapshot["analysis"] or self.stale:
            return super().gather_context()
        self.chunks = self.kb.store.all_chunks()
        for agent, section in (("scope", "deliverables"), ("risks", "risks"),
                               ("blockers", "action_items"), ("blockers", "blockers"),
                               ("blockers", "pending_decisions")):
            self.saved[section] = [row for row in snapshot["analysis"].get(agent, {}).get(section, [])
                                   if row.get("verified") and locate(EvidenceItem(**row), self.chunks)]
        hits, _ = context(self.kb, QUERIES[self.name], self.k, limit=400)
        return hits

    def extra_context(self):
        if not self.saved:
            return ""
        rows = []
        for key, items in self.saved.items():
            for item in items:
                entry = {k: v for k, v in item.items() if v and k in
                         ("source", "evidence", "name", "task", "description", "severity", "owner", "due_date")}
                row = json.dumps(dict(section=key, **entry), ensure_ascii=False)
                if sum(len(text.split()) for text in rows) + len(row.split()) <= 700:
                    rows.append(row)
        return "Verified saved findings (underlying quotes may be cited):\n" + "\n".join(rows)

    def _verify(self, result, hits):
        chunks = self.chunks if self.saved else hits
        super()._verify(result, chunks)
        if self.stale:
            result.not_found.append("Saved analysis is stale. Refresh insights to reconcile drafts.")
        if self.saved:
            reconcile(result, self.saved)
            # Older snapshots predate field checks. Recheck copied rows too.
            suggested = [row for row in result.action_items if row.drafted]
            super()._verify(result, chunks)
            for row in suggested:
                mark(row, "task")
        for story in result.user_stories:
            if story.verified:
                prepare_story(story)
        for risk in result.risk_register:
            risk.generated_defaults = []
            if not self.saved:
                risk.severity = None
            risk.score = None
            if risk.verified:
                prepare_risk(risk)
        if self.chunks:
            add_unowned(result, self.chunks)
        if not self.saved:
            for action in result.action_items:
                if action.verified:
                    mark(action, "task")


def mark(item, *fields):
    item.drafted = True
    item.drafted_fields = list(fields)


def reference(item):
    return item["source"], norm(item["evidence"])


def reconcile(result, saved):
    # The model can enrich a saved issue but cannot replace the source or severity.
    def match(rows, fact):
        return next((row for row in rows if row.verified and
                     (row.source, norm(row.evidence)) == reference(fact)), None)

    stories = []
    for d in saved["deliverables"]:
        row = match(result.user_stories, d)
        if row is None or row in stories or norm(d["name"]) not in norm(row.story):
            row = UserStory(story=d["name"], **d)
        stories.append(row)
    if stories:
        result.user_stories = stories

    risks = []
    for r in saved["risks"]:
        row = match(result.risk_register, r) or RiskRegisterEntry(risk=r["description"], **r)
        row.risk = r["description"]
        row.severity = r["severity"]
        row.owner = r.get("owner")
        risks.append(row)
    result.risk_register = risks

    actions = []
    for key, verb in (("action_items", ""), ("blockers", "Resolve"), ("pending_decisions", "Decide")):
        for fact in saved[key]:
            task = fact.get("task") or f"{verb}: {fact['description']}"
            row = ActionItem(**{**fact, "task": task})
            if verb:
                mark(row, "task")
            actions.append(row)
    result.action_items = actions


def prepare_story(item):
    match = re.fullmatch(r"As an? (.+?),? I want (.+?) so that (.+)", item.story.strip(), re.I)
    role, feature, benefit = match.groups() if match else ("team member", item.story, "I can complete this workflow")
    if norm(role) not in norm(item.evidence):
        role = "team member"
    article = "an" if role[:1].lower() in "aeiou" else "a"
    if not match:
        feature = "to use " + feature
    item.story = f"As {article} {role} I want {feature} so that {benefit}"
    criteria = list(dict.fromkeys(c.strip() for c in item.acceptance_criteria if len(c.split()) >= 3))
    label = feature.removeprefix("to use ").removeprefix("to ")
    for check in (f"Complete {label} with valid input and verify the result is saved.",
                  f"Submit invalid input for {label} and verify an error appears without saving."):
        if len(criteria) < 2:
            criteria.append(check)
    item.acceptance_criteria = criteria[:5]
    priority = re.search(r"\b(high|medium|low|critical) priority\b", item.evidence, re.I)
    item.priority = priority[1].lower() if priority else "unprioritised"
    mark(item, "story", "acceptance_criteria")


def prepare_risk(item):
    rating = {"high": 5, "medium": 3, "low": 1}.get(item.severity, 3)
    for field, default in (("likelihood", 3), ("impact_rating", rating)):
        value = getattr(item, field)
        if value is None or not 1 <= value <= 5:
            setattr(item, field, default)
    item.score = item.likelihood * item.impact_rating
    if not item.mitigation:
        item.generated_defaults.append("mitigation")
    if not item.impact:
        item.generated_defaults.append("impact")
    item.owner = item.owner or "Unassigned"
    item.impact = item.impact or "Dependent work could slip."
    item.mitigation = item.mitigation or f"Review {item.risk} with the team and agree a contingency."
    item.early_warning = item.early_warning or "No progress by the next review."
    mark(item, "likelihood", "impact", "impact_rating", "score", "mitigation", "early_warning")


def add_unowned(result, chunks):
    seen = {(a.source, norm(a.evidence)) for a in result.action_items}
    for h in chunks:
        for raw, row in zip(h["text"].splitlines(), task_rows(h)):
            if row.get("owner", "").casefold() not in ("(blank)", "unassigned", "tbd"):
                continue
            if row.get("status", "").casefold() in ("done", "completed", "closed"):
                continue
            source = h["metadata"]["filename"]
            if (source, norm(raw)) in seen or not 20 <= len(raw) <= 200:
                continue
            due = row.get("due", row.get("due date"))
            if due == "(blank)":
                due = None
            action = ActionItem(task="Assign an owner for " + row["task"], source=source,
                                evidence=raw, verified=True, due_date=due, due_date_iso=iso(due),
                                chunk_index=h["metadata"]["chunk_index"])
            mark(action, "task")
            result.action_items.append(action)
            seen.add((source, norm(raw)))
