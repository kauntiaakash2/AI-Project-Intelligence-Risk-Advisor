"""Central configuration. Every value can be overridden with an environment variable."""
import os
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import load_dotenv, set_key

ENV_FILE = Path(__file__).resolve().parent.parent / ".env"
load_dotenv(ENV_FILE)  # reads .env if present; real environment variables still win

_LLM_PROVIDER_ENV_KEYS = {
    "groq": ("GROQ_API_KEY", "GROQ_MODEL"),
    "gemini": ("GEMINI_API_KEY", "GEMINI_MODEL"),
}


def _env(name: str, default: str):
    # default_factory below calls this at Settings() time, not import time
    return field(default_factory=lambda: os.getenv(name, default))


def _env_int(name: str, default: int):
    return field(default_factory=lambda: int(os.getenv(name, str(default))))


@dataclass(frozen=True)
class Settings:
    embedding_backend: str = _env("EMBEDDING_BACKEND", "sentence-transformers")
    embedding_model: str = _env("EMBEDDING_MODEL", "all-MiniLM-L6-v2")
    chroma_path: str = _env("CHROMA_PATH", "data/chroma")
    upload_dir: str = _env("UPLOAD_DIR", "data/uploads")
    chunk_max_words: int = _env_int("CHUNK_MAX_WORDS", 200)
    chunk_overlap_words: int = _env_int("CHUNK_OVERLAP_WORDS", 30)
    max_upload_mb: int = _env_int("MAX_UPLOAD_MB", 20)
    admin_token: str = _env("ADMIN_TOKEN", "")
    insights_agent_pause_seconds: float = field(
        default_factory=lambda: float(os.getenv("INSIGHTS_AGENT_PAUSE_SECONDS", "0")))
    # Milestone 2 (agents)
    llm_provider: str = _env("LLM_PROVIDER", "groq")
    groq_api_key: str = _env("GROQ_API_KEY", "")
    groq_model: str = _env("GROQ_MODEL", "openai/gpt-oss-120b")
    gemini_api_key: str = _env("GEMINI_API_KEY", "")
    gemini_model: str = _env("GEMINI_MODEL", "gemini-3.7-flash")
    agent_map_reduce: bool = field(default_factory=lambda: os.getenv("AGENT_MAP_REDUCE", "false").lower() == "true")
    query_version: str = _env("QUERY_VERSION", "hybrid")
    agent_full_context_words: int = _env_int("AGENT_FULL_CONTEXT_WORDS", 1200)
    index_version: str = _env("INDEX_VERSION", "2")
    agent_lexical: bool = field(default_factory=lambda: os.getenv("AGENT_LEXICAL", "true").lower() == "true")
    agent_mmr: bool = field(default_factory=lambda: os.getenv("AGENT_MMR", "true").lower() == "true")
    agent_similarity_floor: float = field(default_factory=lambda: float(os.getenv("AGENT_SIMILARITY_FLOOR", "-1")))
    agent_k_per_query: int = _env_int("AGENT_K_PER_QUERY", 3)
    agent_max_context_words: int = _env_int("AGENT_MAX_CONTEXT_WORDS", 1200)
    openai_api_key: str = _env("OPENAI_API_KEY", "")
    openai_model: str = _env("OPENAI_MODEL", "gpt-4o-mini")


def get_settings() -> Settings:
    return Settings()


def _mask_secret(value: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        return ""
    if len(cleaned) <= 8:
        return "*" * len(cleaned)
    return f"{cleaned[:4]}...{cleaned[-4:]}"


def get_llm_status(env_file: Path | None = None) -> dict:
    """Return active LLM provider/model and masked API key status plus storage path."""
    s = get_settings()
    target_env = env_file or ENV_FILE
    provider = s.llm_provider.strip().lower()

    providers: dict[str, dict] = {}
    for name, (key_env, model_env) in _LLM_PROVIDER_ENV_KEYS.items():
        raw_key = getattr(s, f"{name}_api_key", "").strip()
        raw_model = getattr(s, f"{name}_model", "").strip()
        providers[name] = {
            "api_key_configured": bool(raw_key),
            "api_key_masked": _mask_secret(raw_key),
            "api_key_env": key_env,
            "model": raw_model,
            "model_env": model_env,
        }

    active = providers.get(provider, {
        "api_key_configured": False,
        "api_key_masked": "",
        "api_key_env": "",
        "model": "",
        "model_env": "",
    })
    return {
        "provider": provider,
        "model": active["model"],
        "api_key_configured": active["api_key_configured"],
        "api_key_masked": active["api_key_masked"],
        "api_key_env": active["api_key_env"],
        "model_env": active["model_env"],
        "storage_path": str(target_env),
        "env_file_exists": target_env.exists(),
        "providers": providers,
    }


def update_llm_config(
    provider: str | None = None,
    api_key: str | None = None,
    model: str | None = None,
    env_file: Path | None = None,
) -> dict:
    """Persist LLM provider, API key, and/or model to .env and update live env vars."""
    target_env = env_file or ENV_FILE
    current_provider = get_settings().llm_provider.strip().lower()
    target_provider = provider.strip().lower() if provider is not None else current_provider
    if target_provider not in _LLM_PROVIDER_ENV_KEYS:
        raise ValueError(f"Unknown provider '{target_provider}'. Choose from: {', '.join(_LLM_PROVIDER_ENV_KEYS)}")

    updates: dict[str, str] = {}
    if provider is not None:
        updates["LLM_PROVIDER"] = target_provider

    key_env, model_env = _LLM_PROVIDER_ENV_KEYS[target_provider]
    for env_name, raw_val in ((key_env, api_key), (model_env, model)):
        if raw_val is None:
            continue
        cleaned = raw_val.strip()
        if not cleaned:
            continue
        if "\n" in cleaned or "\r" in cleaned:
            raise ValueError(f"Invalid control character in {env_name}.")
        updates[env_name] = cleaned

    if updates:
        target_env.parent.mkdir(parents=True, exist_ok=True)
        target_env.touch(exist_ok=True)
        for env_name, val in updates.items():
            set_key(str(target_env), env_name, val, quote_mode="never")
            os.environ[env_name] = val

    return get_llm_status(env_file=target_env)


SUPPORTED_EXTENSIONS = {".pdf", ".docx", ".csv", ".txt", ".md"}
