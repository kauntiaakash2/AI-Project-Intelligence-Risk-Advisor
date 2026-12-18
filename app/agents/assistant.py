"""Question answering with citations checked against retrieved project chunks."""
from __future__ import annotations

import re
from datetime import date

from pydantic import BaseModel, Field, ValidationError

from app.agents.base import _parse_json
from app.agents.prompts import system
from app.agents.evidence import locate
from app.agents.llm import AgentError, LLMClient
from app.config import get_settings
from app.rag.context import facts, QUERY_VERSION, assistant_queries, context, format_hits
from app.rag.pipeline import KnowledgeBase


class Citation(BaseModel):
    source: str = Field(min_length=1)
    evidence: str = Field(min_length=1)


class Answer(BaseModel):
    conflict: bool = False
    answer: str = Field(min_length=1)
    citations: list[Citation] = Field(default_factory=list)


def _context(hits: list[dict]) -> str:
    return "\n\n".join(
        f"### {hit['metadata']['filename']} (chunk {hit['metadata']['chunk_index']})\n{hit['text']}"
        for hit in hits
    )


def answer_question(kb: KnowledgeBase, llm: LLMClient, question: str,
                    history: list[dict] | None = None) -> dict:
    history = (history or [])[-6:]
    previous_question = next((turn["content"] for turn in reversed(history)
                              if turn["role"] == "user"), "")
    search = f"{previous_question} {question}" if previous_question else question
    settings = get_settings()
    chunks = None
    if settings.query_version == QUERY_VERSION and hasattr(kb, "store"):
        hits, chunks = context(kb, assistant_queries(search), settings.agent_k_per_query)
    else:
        hits = kb.retrieve(search, settings.agent_k_per_query)
    if not hits:
        return {"answer": "I couldn't find relevant uploaded documents for this question.",
                "citations": [], "grounded": False, "answer_confidence": "low"}

    kept = []
    word_count = 0
    for hit in hits:
        words = len(hit["text"].split())
        if chunks is not None or not kept or word_count + words <= settings.agent_max_context_words:
            kept.append(hit)
            word_count += words

    status = bool(re.search(r"\b(status|track|progress|overdue|health)\b", search, re.I))
    passages = format_hits(kept, chunks, status) if chunks is not None else _context(kept)
    conversation = "\n".join(f"{turn['role']}: {turn['content']}" for turn in history)
    conversation = " ".join(conversation.split()[-350:])
    prompt = (
        "Answer the latest question using ONLY the retrieved project document context. "
        "Conversation history may clarify the question, but is not evidence. If the context does not "
        "answer it, say that the documents do not say. Return ONLY JSON in this shape: "
        '{"answer":"...","conflict":false,"citations":[{"source":"filename","evidence":"exact quote"}]}. '
        "Cite each factual claim with a word-for-word quote from its source. Use computed facts for status. When sources conflict include both facts and cite both. If absent return no citations.\n\n"
        f"Conversation history:\n{conversation}\n\nQuestion: {question}\n\nContext:\n<documents>\n{passages}\n</documents>"
    )
    for attempt in range(2):
        raw = llm.generate(system("assistant"), prompt)
        try:
            result = Answer.model_validate(_parse_json(raw))
            break
        except (ValueError, ValidationError) as exc:
            if attempt:
                raise AgentError("Assistant did not return valid JSON after retry.") from exc
            prompt += "\n\nYour previous reply was invalid. Return only the requested JSON object."

    if not result.citations:
        return {"answer": "The supplied document excerpts do not contain this information.",
                "citations": [], "grounded": False, "answer_confidence": "low"}
    sources = {c.source for c in result.citations}
    if (len(result.answer.split()) > 120 or not all(locate(c, kept) for c in result.citations)
            or (result.conflict and len(sources) < 2)):
        return {"answer": "I couldn't verify an answer in the uploaded documents.",
                "citations": [], "grounded": False, "answer_confidence": "low"}
    computed = facts(chunks, date.today()) if chunks and status else {}
    supported = " ".join(c.evidence for c in result.citations) + " " + str(computed)
    if not set(re.findall(r"\d+", result.answer)) <= set(re.findall(r"\d+", supported)):
        return {"answer": "I couldn't verify an answer in the uploaded documents.",
                "citations": [], "grounded": False, "answer_confidence": "low"}
    # Citation breadth is a support indicator, not a probability of correctness.
    confidence = "low" if result.conflict else "high" if len(sources) > 1 else "medium"
    return {"answer": result.answer, "answer_confidence": confidence, "facts": computed,
            "conflict": result.conflict, "citations": [c.model_dump() for c in result.citations],
            "grounded": True}
