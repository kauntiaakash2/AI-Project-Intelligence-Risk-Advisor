"""Output schemas for the three agents. Every item carries evidence + source.

`verified` is NOT set by the LLM: code sets it after checking that the evidence quote
really appears in the retrieved context (see BaseAgent._verify).
"""
from __future__ import annotations

from typing import Optional

from pydantic import BaseModel, Field, field_validator


class EvidenceItem(BaseModel):
    conflict: bool = False
    related: Optional[str] = None
    chunk_index: Optional[int] = None
    field_unverified: list[str] = Field(default_factory=list)
    due_date_iso: Optional[str] = None
    drafted: bool = False
    drafted_fields: list[str] = Field(default_factory=list)
    evidence: str = ""          # verbatim quote from the documents
    source: str = ""            # filename the quote came from
    verified: bool = False      # set by code, never by the model


def _norm_level(v: str) -> str:
    v = str(v).strip().lower()
    return v if v in {"high", "medium", "low"} else "medium"


# ----- Scope & Deliverable agent -----
class Goal(EvidenceItem):
    description: str


class Milestone(EvidenceItem):
    name: str
    due_date: Optional[str] = None      # as written in the document


class Deliverable(EvidenceItem):
    name: str
    description: Optional[str] = None


class Responsibility(EvidenceItem):
    support: list[dict] = Field(default_factory=list)
    person: Optional[str] = None
    role_or_task: str


class ScopeResult(BaseModel):
    goals: list[Goal] = Field(default_factory=list)
    milestones: list[Milestone] = Field(default_factory=list)
    deliverables: list[Deliverable] = Field(default_factory=list)
    out_of_scope: list[Goal] = Field(default_factory=list)
    responsibilities: list[Responsibility] = Field(default_factory=list)
    not_found: list[str] = Field(default_factory=list)


# ----- Risk & Forecast agent -----
class Risk(EvidenceItem):
    owner: Optional[str] = None
    due_date: Optional[str] = None
    status: Optional[str] = None
    affects_dated_milestone: Optional[bool] = None
    has_owner: Optional[bool] = None
    suggested_severity: Optional[str] = None
    overdue: bool = False
    description: str
    category: str = "other"             # schedule | dependency | resource | scope | technical | other
    severity: str = "medium"            # high | medium | low
    forecast: Optional[str] = None      # likely delivery impact if unaddressed
    suggested_mitigation: Optional[str] = None

    @field_validator("severity", mode="before")
    @classmethod
    def _sev(cls, v):
        return _norm_level(v)


class RiskResult(BaseModel):
    risks: list[Risk] = Field(default_factory=list)
    not_found: list[str] = Field(default_factory=list)


# ----- Blocker & Action Item agent -----
class ActionItem(EvidenceItem):
    task: str
    owner: Optional[str] = None
    due_date: Optional[str] = None
    status: Optional[str] = None


class Blocker(EvidenceItem):
    description: str
    affected_work: Optional[str] = None
    owner: Optional[str] = None


class PendingDecision(EvidenceItem):
    description: str
    needs_input_from: Optional[str] = None


class BlockerResult(BaseModel):
    action_items: list[ActionItem] = Field(default_factory=list)
    blockers: list[Blocker] = Field(default_factory=list)
    pending_decisions: list[PendingDecision] = Field(default_factory=list)
    not_found: list[str] = Field(default_factory=list)


# ----- Milestone 3 generated project documents -----
class UserStory(EvidenceItem):
    priority: str = "unprioritised"
    story: str
    acceptance_criteria: list[str] = Field(default_factory=list)


class RiskRegisterEntry(EvidenceItem):
    generated_defaults: list[str] = Field(default_factory=list)
    severity: Optional[str] = None
    likelihood: Optional[int] = None
    impact_rating: Optional[int] = None
    score: Optional[int] = None
    early_warning: Optional[str] = None
    risk: str
    impact: Optional[str] = None
    mitigation: Optional[str] = None
    owner: Optional[str] = None


class DocumentationResult(BaseModel):
    user_stories: list[UserStory] = Field(default_factory=list)
    risk_register: list[RiskRegisterEntry] = Field(default_factory=list)
    action_items: list[ActionItem] = Field(default_factory=list)
    not_found: list[str] = Field(default_factory=list)
