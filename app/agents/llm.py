"""LLM access behind one tiny interface so agents can be tested without a network.

Providers: groq (default), gemini. Choose with LLM_PROVIDER in .env.
"""
from __future__ import annotations

import time
from typing import Protocol

from app.config import get_settings


class AgentError(Exception):
    """Raised when an agent cannot produce a valid result."""


class LLMConfigError(AgentError):
    """Raised when the provider is not configured (e.g. missing API key)."""


class LLMClient(Protocol):
    def generate(self, system: str, prompt: str) -> str: ...


_TRANSIENT = ("429", "500", "502", "503", "504", "rate", "unavailable", "overloaded", "timeout")


def _with_retries(call, provider: str) -> str:
    """Retry rate-limit / server errors with backoff (0s, 5s, 20s)."""
    last: Exception | None = None
    for delay in (0, 5, 20):
        if delay:
            time.sleep(delay)
        try:
            return call()
        except Exception as exc:
            last = exc
            if not any(t in str(exc).lower() for t in _TRANSIENT):
                break
    raise AgentError(f"{provider} request failed: {last}")


class GroqClient:
    def __init__(self, api_key: str, model: str, client=None):
        if client is None:
            from groq import Groq
            client = Groq(api_key=api_key)
        self.client, self.model = client, model

    def generate(self, system: str, prompt: str) -> str:
        def call() -> str:
            resp = self.client.chat.completions.create(
                model=self.model,
                temperature=0,
                response_format={"type": "json_object"},   # JSON mode: prompt already says "JSON"
                messages=[{"role": "system", "content": system},
                          {"role": "user", "content": prompt}],
            )
            return resp.choices[0].message.content or ""
        return _with_retries(call, "Groq")


class GeminiClient:
    def __init__(self, api_key: str, model: str):
        from google import genai
        from google.genai import types
        self._types = types
        self.client = genai.Client(api_key=api_key)
        self.model = model

    def generate(self, system: str, prompt: str) -> str:
        cfg = self._types.GenerateContentConfig(
            system_instruction=system, temperature=0.0, response_mime_type="application/json")

        def call() -> str:
            resp = self.client.models.generate_content(model=self.model, contents=prompt, config=cfg)
            return resp.text or ""
        return _with_retries(call, "Gemini")


def get_llm() -> LLMClient:
    s = get_settings()
    provider = s.llm_provider.strip().lower()
    if provider == "groq":
        if not s.groq_api_key:
            raise LLMConfigError("GROQ_API_KEY is not set. Add it to your .env file.")
        return GroqClient(s.groq_api_key, s.groq_model)
    if provider == "gemini":
        if not s.gemini_api_key:
            raise LLMConfigError("GEMINI_API_KEY is not set. Add it to your .env file.")
        return GeminiClient(s.gemini_api_key, s.gemini_model)
    raise LLMConfigError(f"Unknown LLM_PROVIDER '{s.llm_provider}'. Use 'groq' or 'gemini'.")
