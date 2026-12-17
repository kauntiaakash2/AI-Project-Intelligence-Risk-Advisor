import pytest

from app.rag import vector_store


@pytest.fixture(autouse=True)
def isolated_env(monkeypatch, tmp_path):
    """Each test gets its own Chroma dir, upload dir and the offline hash embedder."""
    monkeypatch.setenv("EMBEDDING_BACKEND", "hash")
    monkeypatch.setenv("INSIGHTS_AGENT_PAUSE_SECONDS", "0")
    monkeypatch.setenv("CHROMA_PATH", str(tmp_path / "chroma"))
    monkeypatch.setenv("UPLOAD_DIR", str(tmp_path / "uploads"))
    vector_store._client.cache_clear()
    yield
    vector_store._client.cache_clear()


@pytest.fixture(scope="session")
def samples(tmp_path_factory):
    import os
    from pathlib import Path
    from scripts import make_samples
    cwd = os.getcwd()
    d = tmp_path_factory.mktemp("work")
    os.chdir(d)
    make_samples.main()
    os.chdir(cwd)
    return Path(d) / "sample_docs"
