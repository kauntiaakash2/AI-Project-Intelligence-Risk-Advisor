from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_upload_list_query_delete(samples):
    with open(samples / "meeting_notes.txt", "rb") as f:
        r = client.post("/projects/p1/documents", files={"file": ("meeting_notes.txt", f, "text/plain")})
    assert r.status_code == 200
    doc_id = r.json()["doc_id"]

    assert client.get("/projects/p1/documents").json()[0]["filename"] == "meeting_notes.txt"

    q = client.post("/projects/p1/query", json={"query": "pending decision database", "k": 2}).json()
    assert q["results"]

    assert client.delete(f"/projects/p1/documents/{doc_id}").status_code == 200
    assert client.get("/projects/p1/documents").json() == []


def test_bad_extension_400():
    r = client.post("/projects/p1/documents", files={"file": ("a.exe", b"xx", "application/octet-stream")})
    assert r.status_code == 400


def test_corrupt_pdf_422():
    r = client.post("/projects/p1/documents", files={"file": ("a.pdf", b"garbage", "application/pdf")})
    assert r.status_code == 422


def test_llm_settings_get_and_put(monkeypatch, tmp_path):
    from app import config

    env_path = tmp_path / ".env"
    monkeypatch.setattr(config, "ENV_FILE", env_path)
    monkeypatch.setenv("LLM_PROVIDER", "groq")
    monkeypatch.setenv("GROQ_API_KEY", "gsk_1234567890abcd")
    monkeypatch.setenv("GROQ_MODEL", "llama-3.3-70b-versatile")
    monkeypatch.setenv("GEMINI_API_KEY", "")
    monkeypatch.setenv("GEMINI_MODEL", "")

    r = client.get("/settings/llm")
    assert r.status_code == 200
    data = r.json()
    assert data["provider"] == "groq"
    assert data["api_key_configured"] is True
    assert data["api_key_masked"] == "gsk_...abcd"
    assert "1234567890" not in str(data)
    assert data["storage_path"] == str(env_path)

    upd = client.put(
        "/settings/llm",
        json={"provider": "gemini", "api_key": "AIzaSyTestKey9876", "model": "gemini-2.5-flash"},
    )
    assert upd.status_code == 200
    u = upd.json()
    assert u["provider"] == "gemini"
    assert u["model"] == "gemini-2.5-flash"
    assert u["api_key_configured"] is True
    assert u["api_key_masked"] == "AIza...9876"
    assert env_path.exists()
    content = env_path.read_text(encoding="utf-8")
    assert "LLM_PROVIDER=gemini" in content
    assert "GEMINI_MODEL=gemini-2.5-flash" in content

    bad = client.put("/settings/llm", json={"provider": "invalid_provider"})
    assert bad.status_code == 400
