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
    landing = client.get("/").text
    page = client.get("/dashboard.html").text
    assert 'data-page="dashboard"' in page
    assert page.index('src="assets/dashboard.js"') < page.index('src="portal.js"')
    assert 'href="assets/dashboard.css"' in page
    assert "mountDashboardBento" in client.get("/assets/dashboard.js").text
    assert ".magic-bento" in client.get("/assets/dashboard.css").text
    page = client.get("/workspace.html").text
    assert page.index('src="assets/workspace.js"') < page.index('src="portal.js"')
    assert "mountFileUpload" in client.get("/assets/workspace.js").text
    assert "#fileUpload" in client.get("/assets/workspace.css").text
    js = client.get("/portal.js").text
    for source in (landing, js):
        nav = source.split('<nav class="primary-nav"', 1)[1].split("</nav>", 1)[0]
        assert nav.split('href="', 1)[1].startswith('dashboard.html"')
    dashboard = js.split("function renderDashboard", 1)[1].split("function initDashboard", 1)[0]
    assert dashboard.count("resultGroup(") == 2
    assert 'resultGroup("Top risks"' in dashboard and 'resultGroup("Actions"' in dashboard
    assert "findingsMap(data.analysis)" in dashboard and "workChart(blockers)" in dashboard
    for label in ("Overall health", "Scope clarity", "Timeline health", "Blocker health"):
        assert label in dashboard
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


def test_refresh_incremental_and_failure(monkeypatch):
    from unittest.mock import Mock
    from app.agents import runner
    from app.agents.llm import AgentError

    base = "/projects/view"
    monkeypatch.setenv("INSIGHTS_AGENT_PAUSE_SECONDS", "2.5")
    delays = []
    monkeypatch.setattr(runner.time, "sleep", delays.append)
    model = Mock(model="scripted")
    quote = "Meera to test registration"
    item = {"task": quote, "source": "notes.txt", "evidence": quote}
    bad = dict(item, source="plan.txt", verified=True)
    model.generate.side_effect = ["{}"] * 5 + [json.dumps({"action_items": [item, bad]}),
                                               "{}", AgentError("quota exhausted")]
    monkeypatch.setattr(main, "get_llm", lambda: model)

    def upload(name, content):
        return client.post(base + "/documents", files={"file": (name, content)}).json()

    upload("plan.txt", "Project kickoff meeting")
    assert client.post(base + "/analyze").status_code == 200
    assert client.get(url).json()["analysis"]["blockers"]["action_items"] == []
    upload("notes.txt", quote)
    assert client.get(url).json()["changes"]["added"] == ["notes.txt"]
    assert client.get(url).json()["stale"]
    assert len(client.get(base + "/documents").json()) == 2
    hits = client.post(base + "/query", json={"query": quote}).json()["results"]
    assert quote in hits[0]["text"]
    assert model.generate.call_count == 3
    result = client.post(base + "/insights/refresh").json()
    assert not result["stale"] and result["model"] == "scripted"
    assert delays == [2.5, 2.5]
    actions = result["analysis"]["blockers"]["action_items"]
    assert actions[0]["task"] == quote and actions[0]["verified"]
    assert not actions[1]["verified"]
    path = snapshot_path("view")
    old = path.read_bytes()
    assert json.loads(old)["fingerprint"] == sorted(d["doc_id"] for d in main.KnowledgeBase("view").documents())
    upload("notes.txt", quote)
    assert not client.get(url).json()["stale"]
    upload("notes.txt", "Meera completed registration")
    assert client.get(url).json()["changes"]["replaced"] == ["notes.txt"]
    failed = client.post(base + "/insights/refresh")
    assert failed.status_code == 502 and failed.json()["detail"] == "quota exhausted"
    assert path.read_bytes() == old
    assert client.get(url).json()["stale"]
    assert client.get("/projects/other/dashboard").json()["analysis"] is None


def test_invalid_snapshot_path():
    import pytest
    with pytest.raises(ValueError):
        snapshot_path("../outside")
