import json

from fastapi.testclient import TestClient

from app import main
from app.insights import snapshot_path

client = TestClient(main.app)
url = "/projects/view/dashboard"


def test_empty_dashboard_and_navigation(monkeypatch):
    monkeypatch.setattr(main, "get_llm", lambda: 1 / 0)
    data = client.get(url).json()
    assert data["analysis"] is None and data["health"] is None
    assert not data["stale"] and data["document_count"] == 0
    assert 'href="dashboard.html"' in client.get("/").text
    assert 'data-page="dashboard"' in client.get("/dashboard.html").text
    js = client.get("/portal.js").text
    assert 'data-nav="dashboard"' in js
    assert "innerHTML" not in js.split("function renderDashboard")[1]


def test_read_saved_and_stale_dashboard(monkeypatch):
    monkeypatch.setattr(main, "get_llm", lambda: 1 / 0)
    kb = main.KnowledgeBase("view")
    doc = client.post("/projects/view/documents", files={"file": ("scope.txt", b"Launch beta")}).json()
    analysis = {"scope": {"goals": [{"verified": True, "description": "Launch beta",
                                      "source": "scope.txt", "evidence": "Launch beta"}]},
                "risks": {}, "blockers": {}}
    path = snapshot_path("view")
    path.parent.mkdir(parents=True)
    path.write_text(json.dumps(dict(analysis=analysis, model="scripted", timestamp="2026-01-01T00:00:00Z",
                                    documents=kb.documents(), fingerprint=[doc["doc_id"]])))
    data = client.get(url).json()
    assert data["analysis"] == analysis and data["health"]["score"] == 75
    assert data["document_count"] == 1 and not data["stale"]
    kb.remove_document(doc["doc_id"])
    assert client.get(url).json()["stale"]
