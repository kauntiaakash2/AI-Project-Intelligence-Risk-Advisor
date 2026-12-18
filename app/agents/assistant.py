"""Question answering with citations checked against retrieved project chunks."""
from __future__ import annotations

import re

from pydantic import BaseModel, Field, ValidationError

from app.agents.base import GROUNDING_RULES, _parse_json
from app.agents.llm import AgentError, LLMClient
from app.config import get_settings
from app.rag.context import QUERY_VERSION, assistant_queries, compact, context, format_hits
from app.rag.pipeline import KnowledgeBase


class Citation(BaseModel):
    source: str = Field(min_length=1)
    evidence: str = Field(min_length=1)


class Answer(BaseModel):
    answer: str = Field(min_length=1)
    citations: list[Citation] = Field(default_factory=list)


def _norm(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip().lower()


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
                "citations": [], "grounded": False}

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
    prompt = (
        "Answer the latest question using ONLY the retrieved project document context. "
        "Conversation history may clarify the question, but is not evidence. If the context does not "
        "answer it, say that the documents do not say. Return ONLY JSON in this shape: "
        '{"answer":"...","citations":[{"source":"filename","evidence":"exact quote"}]}. '
        "Cite each factual claim with a word-for-word quote from its source.\n\n"
        f"Conversation history:\n{conversation}\n\nQuestion: {question}\n\nContext:\n{passages}"
    )
    for attempt in range(2):
        raw = llm.generate(GROUNDING_RULES, prompt)
        try:
            result = Answer.model_validate(_parse_json(raw))
            break
        except (ValueError, ValidationError) as exc:
            if attempt:
                raise AgentError("Assistant did not return valid JSON after retry.") from exc
            prompt += "\n\nYour previous reply was invalid. Return only the requested JSON object."

    verified = []
    for citation in result.citations:
        quote = _norm(citation.evidence)
        if len(quote) < 8:
            continue
        if any(hit["metadata"]["filename"] == citation.source and any(quote in _norm(t) for t in (hit["text"], compact(hit)))
               for hit in kept):
            verified.append({"source": citation.source, "evidence": citation.evidence})
    if not verified:
        return {"answer": "I couldn't verify an answer in the uploaded documents.",
                "citations": [], "grounded": False}
    return {"answer": result.answer, "citations": verified, "grounded": True}
