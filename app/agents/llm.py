"""LLM access behind one tiny interface so agents can be tested without a network.

Providers: groq (default), gemini. Choose with LLM_PROVIDER in .env.
"""
from __future__ import annotations

import re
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


def _retry_after_seconds(exc: Exception) -> float | None:
    response = getattr(exc, "response", None)
    headers = getattr(response, "headers", None)
    if not headers:
        return None
    value = headers.get("retry-after") or headers.get("Retry-After")
    if value is None:
        return None
    try:
        return min(max(float(value), 0.0), 60.0)
    except (TypeError, ValueError):
        return None


def _is_json_failure(exc: Exception) -> bool:
    message = str(exc).lower()
    return "json_validate_failed" in message or "failed to validate json" in message


def _with_retries(call, provider: str, model: str) -> str:
    """Retry transient errors up to three attempts, respecting Retry-After for rate limits."""
    last: Exception | None = None
    for attempt in range(3):
        try:
            return call()
        except Exception as exc:
            last = exc
            message = str(exc).lower()
            if (getattr(exc, "status_code", None) == 401 or "invalid_api_key" in message
                    or "invalid api key" in message or "error code: 401" in message):
                key_name = "GROQ_API_KEY" if provider == "Groq" else "GEMINI_API_KEY"
                raise AgentError(
                    f"{provider} rejected the API key. Replace {key_name} in LLM settings with a valid "
                    "key, then try again. If you set the key in your shell, update or unset it and "
                    "restart the server; shell values override .env."
                ) from exc
            if "413" in message or "request too large" in message:
                raise AgentError(
                    f"The request is larger than your token-per-minute limit for model {model}. "
                    "Lower AGENT_MAX_CONTEXT_WORDS or AGENT_K_PER_QUERY in .env, or choose a model "
                    "with a higher limit."
                ) from exc
            if "429" in message and ("tokens per day" in message or "(tpd)" in message):
                retry = re.search(r"please try again in ([0-9hms.]+)", message)
                wait = (f" The provider suggests trying again in {retry.group(1).rstrip('.')}."
                        if retry else " Try again after the quota resets.")
                raise AgentError(
                    f"{provider} daily token limit reached for model {model}.{wait} "
                    "Use a model or provider with available quota if you need to continue now."
                ) from exc
            json_failure = _is_json_failure(exc)
            if attempt == 2 or not (json_failure or any(t in message for t in _TRANSIENT)):
                break
            if json_failure:
                continue
            is_rate_limit = "429" in message or "rate" in message
            delay = _retry_after_seconds(exc) if is_rate_limit else None
            if delay is None:
                delay = (5, 20)[attempt]
            time.sleep(delay)
    if last and _is_json_failure(last):
        raise AgentError(
            f"{provider} could not generate valid JSON for model {model} after 3 attempts. "
            "Try a different model or lower AGENT_MAX_CONTEXT_WORDS in .env."
        ) from last
    raise AgentError(f"{provider} request failed: {last}")


class GroqClient:
    def __init__(self, api_key: str, model: str, client=None):
        if client is None:
            from groq import Groq
            client = Groq(api_key=api_key)
        self.client, self.model = client, model

    def generate(self, system: str, prompt: str) -> str:
        json_failures = 0

        def call() -> str:
            nonlocal json_failures
            # Repeating an identical request at temperature 0 tends to repeat the same bad reply,
            # so vary it: first less reasoning, then no JSON mode (the caller parses and validates).
            options: dict = {"temperature": 0.2 if json_failures else 0}
            if json_failures < 2:
                options["response_format"] = {"type": "json_object"}   # the prompt already says "JSON"
            if json_failures and "gpt-oss" in self.model:
                options["extra_body"] = {"reasoning_effort": "low"}
            try:
                resp = self.client.chat.completions.create(
                    model=self.model,
                    messages=[{"role": "system", "content": system},
                              {"role": "user", "content": prompt}],
                    **options,
                )
            except Exception as exc:
                json_failures += _is_json_failure(exc)
                raise
            return resp.choices[0].message.content or ""
        return _with_retries(call, "Groq", self.model)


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
        return _with_retries(call, "Gemini", self.model)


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
