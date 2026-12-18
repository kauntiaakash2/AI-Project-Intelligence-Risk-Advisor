"""Shared agent loop: retrieve -> prompt -> LLM -> parse -> validate -> verify evidence."""
from __future__ import annotations

import datetime as dt
import json
import logging
import re
from typing import ClassVar

from pydantic import BaseModel, ValidationError

from app.agents.llm import AgentError, LLMClient
from app.agents.schemas import EvidenceItem
from app.config import get_settings
from app.rag.context import QUERY_VERSION, QUERIES, context, format_hits, compact
from app.rag.pipeline import KnowledgeBase

GROUNDING_RULES = """You analyse project documents for a software team.
Rules you must follow:
1. Use ONLY the provided context. Never use outside knowledge or assumptions.
2. Every item you return must include "evidence": an exact, word-for-word quote copied from the context
   (a sentence or a clause, not a paraphrase), and "source": the filename shown in the context header.
3. If something is not stated in the context, leave it out and list it under "not_found". Do not guess.
4. Do not repeat the same fact twice. Merge duplicates.
5. Return ONLY one JSON object matching the requested format. No markdown, no commentary."""

logger = logging.getLogger(__name__)


def _norm(s: str) -> str:
    return re.sub(r"\s+", " ", s).strip().lower()


def _parse_json(raw: str) -> dict:
    raw = raw.strip()
    raw = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw, flags=re.IGNORECASE)
    data = json.loads(raw)
    if not isinstance(data, dict):
        raise ValueError("top-level JSON must be an object")
    return data


class BaseAgent:
    name: ClassVar[str]
    result_model: ClassVar[type[BaseModel]]
    queries: ClassVar[list[str]]
    task: ClassVar[str]              # what to extract
    output_format: ClassVar[str]     # example JSON shown to the model

    def __init__(self, kb: KnowledgeBase, llm: LLMClient,
                 k_per_query: int | None = None, today: dt.date | None = None):
        self.kb, self.llm = kb, llm
        self.k = k_per_query or get_settings().agent_k_per_query
        self.today = today or dt.date.today()

    # ---- retrieval ----
    def gather_context(self) -> list[dict]:
        self.chunks = None
        if get_settings().query_version == QUERY_VERSION and hasattr(self.kb, "store"):
            hits, self.chunks = context(self.kb, QUERIES[self.name], self.k)
            return hits
        seen: dict[str, dict] = {}
        for q in self.queries:
            for hit in self.kb.retrieve(q, self.k):
                current = seen.get(hit["chunk_id"])
                if current is None or hit["score"] > current["score"]:
                    seen[hit["chunk_id"]] = hit

        candidates = sorted(seen.values(), key=lambda hit: hit["score"], reverse=True)
        word_budget = get_settings().agent_max_context_words
        kept = []
        used_words = 0
        for hit in candidates:
            chunk_words = len(hit["text"].split())
            if not kept or used_words + chunk_words <= word_budget:
                kept.append(hit)
                used_words += chunk_words

        if len(kept) < len(candidates):
            logger.warning("Context trimmed: kept %s of %s chunks", len(kept), len(candidates))
        return sorted(kept, key=lambda hit: (hit["metadata"]["filename"], hit["metadata"]["chunk_index"]))

    @staticmethod
    def format_context(hits: list[dict]) -> str:
        blocks = []
        for h in hits:
            md = h["metadata"]
            blocks.append(f"### {md['filename']} (chunk {md['chunk_index']})\n{h['text']}")
        return "\n\n".join(blocks)

    # ---- prompting ----
    def extra_context(self) -> str:
        return ""

    def build_prompt(self, context: str) -> str:
        extra = self.extra_context()
        return (
            f"Today's date: {self.today.isoformat()}\n\n"
            f"TASK:\n{self.task}\n\n"
            f"OUTPUT FORMAT (JSON):\n{self.output_format}\n\n"
            + (f"ADDITIONAL INFORMATION:\n{extra}\n\n" if extra else "")
            + f"CONTEXT (project documents):\n{context}"
        )

    # ---- verification ----
    def _verify(self, result: BaseModel, hits: list[dict]) -> None:
        sources = [(h["metadata"]["filename"], _norm(text)) for h in hits
                   for text in (h["text"], compact(h))]
        for value in result.__dict__.values():
            if not isinstance(value, list):
                continue
            for item in value:
                if isinstance(item, EvidenceItem):
                    ev = _norm(item.evidence)
                    item.verified = len(ev) >= 8 and any(
                        item.source == filename and ev in text for filename, text in sources
                    )

    # ---- main entry ----
    def run(self) -> BaseModel:
        hits = self.gather_context()
        if not hits:
            return self.result_model(not_found=["No documents have been indexed for this project."])

        chunks = getattr(self, "chunks", None)
        context = (format_hits(hits, chunks, self.name in ("risks", "blockers"), self.today)
                   if chunks is not None else self.format_context(hits))
        prompt = self.build_prompt(context)
        error_note = ""
        for attempt in range(2):                       # one retry on bad JSON / schema mismatch
            raw = self.llm.generate(GROUNDING_RULES, prompt + error_note)
            try:
                result = self.result_model.model_validate(_parse_json(raw))
                break
            except (ValueError, ValidationError) as exc:
                error_note = (f"\n\nYour previous reply was invalid ({str(exc)[:300]}). "
                              "Reply again with ONLY valid JSON in the requested format.")
        else:
            raise AgentError(f"{self.name}: model did not return valid JSON after retry.")

        self._verify(result, hits)
        if chunks and (len(hits) < len(chunks) or any(h.get("partial") for h in hits)):
            result.not_found.append(f"Partial coverage: {len(hits)} of {len(chunks)} chunks shown.")
        return result
