"""Run one or all agents. The risk agent receives the scope result when both run."""
from __future__ import annotations

import datetime as dt
import time

from app.agents.evidence import consolidate, canonicalize
from app.config import get_settings
from app.rag.context import compact, order
from app.agents.blocker_agent import BlockerAgent
from app.agents.llm import AgentError, LLMClient
from app.agents.registers import include_registers
from app.agents.risk_agent import RiskAgent
from app.agents.scope_agent import ScopeAgent
from app.agents.schemas import ScopeResult
from app.rag.pipeline import KnowledgeBase

AGENT_NAMES = ("scope", "risks", "blockers")


def run_agents(kb: KnowledgeBase, llm: LLMClient, which: str = "all",
               today: dt.date | None = None, scope: ScopeResult | None = None,
               pause: float = 0, windows=None, partial=False) -> dict:
    if which != "all" and which not in AGENT_NAMES:
        raise AgentError(f"Unknown agent '{which}'. Choose from: all, {', '.join(AGENT_NAMES)}")
    wanted = AGENT_NAMES if which == "all" else (which,)
    out: dict = {}
    scope_result = scope
    calls = 0
    failures = {}
    for cls in (ScopeAgent, RiskAgent, BlockerAgent):
        if cls.name not in wanted:
            continue
        options = {"scope": scope_result} if cls is RiskAgent else {}
        agent = cls(kb, llm, today=today, **options)
        merged = cls.result_model()
        shown = []
        try:
            for window in windows or [None]:
                if calls and pause > 0:
                    time.sleep(pause)
                calls += 1
                result = agent.run(window=window)
                shown.extend(agent.shown)
                for field, values in vars(result).items():
                    getattr(merged, field).extend(values)
        except AgentError as exc:
            if not partial:
                raise
            failures[cls.name] = str(exc)
            continue
        if windows:
            canonicalize(merged)
            merged.not_found = ["Window-specific gaps: " + note for note in dict.fromkeys(merged.not_found)]
        if cls is ScopeAgent:
            scope_result = merged
        total = len(shown)
        if not windows:
            if agent.chunks is not None:
                total = len(agent.chunks)
            elif hasattr(kb, "store"):
                total = kb.store.count()
        out[cls.name] = merged.model_dump()
        out[cls.name]["coverage"] = {
            "documents": sorted({order(hit)[0] for hit in shown}),
            "chunks_shown": len(shown), "chunks_total": total,
        }
    if failures:
        out["_failures"] = failures
    if hasattr(kb, "store") and ("risks" in out or "blockers" in out):
        include_registers(out, kb.store.all_chunks())
    return consolidate(out)


def plan_windows(kb):
    settings = get_settings()
    if not settings.agent_map_reduce:
        return []
    windows, size = [], 0
    for hit in sorted(kb.store.all_chunks(), key=order):
        words = len(compact(hit).split())
        if words > settings.agent_max_context_words:
            raise AgentError("A chunk exceeds the window budget. Reindex with smaller chunks.")
        if not windows or size + words > settings.agent_max_context_words:
            windows.append([])
            size = 0
        windows[-1].append(hit)
        size += words
    return windows
