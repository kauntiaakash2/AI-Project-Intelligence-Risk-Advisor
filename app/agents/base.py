"""Shared agent loop: retrieve -> prompt -> LLM -> parse -> validate -> verify evidence."""
from __future__ import annotations

import datetime as dt
import json
import logging
import re
from typing import ClassVar

from pydantic import BaseModel, ValidationError

from app.agents.llm import AgentError, LLMClient
from app.config import get_settings
from app.rag.context import QUERY_VERSION, QUERIES, context, format_hits
from app.rag.pipeline import KnowledgeBase

from app.agents.evidence import verify, canonicalize
from app.agents.prompts import system

logger = logging.getLogger(__name__)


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
        self.chunks = None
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
            + f"CONTEXT (project documents):\n<documents>\n{context}\n</documents>"
        )

    # ---- verification ----
    def _verify(self, result: BaseModel, hits: list[dict]) -> None:
        verify(result, hits, self.today)

    # ---- main entry ----
    def run(self, *, window=None) -> BaseModel:
        if window is None:
            hits = self.gather_context()
        else:
            self.chunks = hits = window
        self.shown = hits
        if not hits:
            return self.result_model(not_found=["No documents have been indexed for this project."])

        chunks = self.chunks
        context = (format_hits(hits, chunks, self.name in ("risks", "blockers"), self.today)
                   if chunks is not None else self.format_context(hits))
        prompt = self.build_prompt(context)
        error_note = ""
        for attempt in range(2):                       # one retry on bad JSON / schema mismatch
            raw = self.llm.generate(system(self.name), prompt + error_note)
            try:
                result = self.result_model.model_validate(_parse_json(raw))
                break
            except (ValueError, ValidationError) as exc:
                error_note = (f"\n\nYour previous reply was invalid ({str(exc)[:300]}). "
                              "Reply again with ONLY valid JSON in the requested format.")
        else:
            raise AgentError(f"{self.name}: model did not return valid JSON after retry.")

        self._verify(result, hits)
        canonicalize(result)
        if chunks and (len(hits) < len(chunks) or any(h.get("partial") for h in hits)):
            result.not_found.append(f"Partial coverage: {len(hits)} of {len(chunks)} chunks shown.")
        return result
