"""Central configuration. Every value can be overridden with an environment variable."""
import os
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import load_dotenv

ENV_FILE = Path(__file__).resolve().parent.parent / ".env"
load_dotenv(ENV_FILE)  # reads .env if present; real environment variables still win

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


def get_settings() -> Settings:
    return Settings()


SUPPORTED_EXTENSIONS = {".pdf", ".docx", ".csv", ".txt", ".md"}
