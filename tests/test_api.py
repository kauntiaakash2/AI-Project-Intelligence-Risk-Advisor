from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_workflow_pages_are_served_and_linked_from_landing():
    landing = client.get("/")
    assert landing.status_code == 200
    for page in ("workspace", "agents", "documentation", "health"):
        path = f"/{page}.html"
        response = client.get(path)
        assert response.status_code == 200
        assert f'data-page="{page}"' in response.text
        assert 'assistant-widget.js' in response.text
        assert f'href="{page}.html"' in landing.text
    assert client.get("/portal.js").status_code == 200
    assert client.get("/assistant-widget.js").status_code == 200
    assert client.get("/conversation.html").status_code == 404
    assert 'href="conversation.html"' not in landing.text
    assert 'href="reports.html"' not in landing.text
    assert "Your project starts in the workspace." not in landing.text
    assert "API Online" not in landing.text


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


def test_upload_limit_removes_partial_file(monkeypatch, tmp_path):
    upload_dir = tmp_path / "uploads"
    monkeypatch.setenv("UPLOAD_DIR", str(upload_dir))
    monkeypatch.setenv("MAX_UPLOAD_MB", "1")
    content = b"x" * (1024 * 1024 + 1)

    response = client.post(
        "/projects/upload-limit/documents",
        files={"file": ("large.txt", content, "text/plain")},
    )

    assert response.status_code == 413
    assert "1 MB upload limit" in response.json()["detail"]
    project_uploads = upload_dir / "upload-limit"
    assert not project_uploads.exists() or list(project_uploads.iterdir()) == []


def test_llm_settings_get_and_put(monkeypatch, tmp_path):
    from app import config

    env_path = tmp_path / ".env"
    monkeypatch.setattr(config, "ENV_FILE", env_path)
    monkeypatch.setenv("LLM_PROVIDER", "groq")
    monkeypatch.setenv("ADMIN_TOKEN", "")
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


def test_llm_settings_require_admin_token_when_configured(monkeypatch):
    monkeypatch.setenv("ADMIN_TOKEN", "admin-secret")

    for method in (client.get, lambda path, **kwargs: client.put(path, json={}, **kwargs)):
        assert method("/settings/llm").status_code == 401
        assert method("/settings/llm", headers={"X-Admin-Token": "wrong"}).status_code == 401
        assert method("/settings/llm", headers={"X-Admin-Token": "admin-secret"}).status_code == 200


def test_llm_settings_reject_non_loopback_without_admin_token(monkeypatch):
    monkeypatch.setenv("ADMIN_TOKEN", "")
    remote_client = TestClient(app, client=("192.0.2.10", 51000))

    assert remote_client.get("/settings/llm").status_code == 403
    assert remote_client.put("/settings/llm", json={}).status_code == 403
