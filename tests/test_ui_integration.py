import json

from fastapi.testclient import TestClient

from app import main

client = TestClient(main.app)
root = "/projects/integration"


class Script:
    model = "scripted"

    def __init__(self, reply):
        self.calls = 0
        self.reply = reply

    def generate(self, *args, **kwargs):
        self.calls += 1
        return json.dumps(self.reply)


def upload(name, text):
    assert client.post(root + "/documents", files={"file": (name, text.encode())}).is_success


def test_saved_coverage(monkeypatch):
    model = Script({})
    monkeypatch.setattr(main, "get_llm", lambda: model)
    upload("notes.txt", "The team will complete the pilot in April.")
    assert client.get(root + "/dashboard").json()["analysis"] is None
    assert model.calls == 0
    analysis = client.post(root + "/analyze").json()
    assert client.get(root + "/dashboard").json()["analysis"] == analysis
    assert model.calls == 3
    for agent in ("scope", "risks", "blockers"):
        assert analysis[agent]["coverage"] == {
            "documents": ["notes.txt"], "chunks_shown": 1, "chunks_total": 1,
        }


def test_answer_support_and_status(monkeypatch):
    citations = [{"source": "plan.txt", "evidence": "Launch is planned for December 12."},
                 {"source": "notes.txt", "evidence": "Launch is planned for December 15."}]
    model = Script({"answer": "Launch dates disagree.", "conflict": True, "citations": citations})
    monkeypatch.setattr(main, "get_llm", lambda: model)

    def ask():
        return client.post(root + "/ask", json={"question": "What is the status?"}).json()

    assert ask()["answer_confidence"] == "low" and model.calls == 0
    for citation in citations:
        upload(citation["source"], citation["evidence"])
    upload("tasks.csv", "Task,Owner,Status,Due\nReview,,Open,2001-01-01")
    answer = ask()
    assert answer["conflict"] and answer["answer_confidence"] == "low"
    assert answer["citations"] == citations
    assert answer["facts"] == {"overdue": 1, "unowned": 1, "statuses": {"open": 1}}
    model.reply.update(conflict=False, answer="Both mention launch.")
    assert ask()["answer_confidence"] == "high"
    model.reply.update(citations=citations[:1], answer="Launch is planned.")
    assert ask()["answer_confidence"] == "medium"
    model.reply.update(citations=[])
    assert ask()["answer_confidence"] == "low"
    assert model.calls == 4


def test_index_status_and_rebuild(monkeypatch):
    monkeypatch.setattr(main, "get_llm", lambda: 1 / 0)
    assert not client.get(root + "/index-status").json()["out_of_date"]
    monkeypatch.setenv("QUERY_VERSION", "legacy")
    upload("project.txt", "Project plan. " * 300)
    before = client.get(root + "/documents").json()[0]
    monkeypatch.setenv("QUERY_VERSION", "hybrid")
    assert client.get(root + "/index-status").json()["outdated_files"] == ["project.txt"]
    result = client.post(root + "/reindex").json()
    assert result["reindexed"] == 1 and not result["out_of_date"]
    after = client.get(root + "/documents").json()[0]
    assert after["uploaded_at"] == before["uploaded_at"]
    assert after["chunks"] > before["chunks"]
    monkeypatch.setenv("QUERY_VERSION", "legacy")
    assert client.post(root + "/reindex").is_success
    assert client.get(root + "/documents").json()[0]["chunks"] == before["chunks"]


def test_missing_original_preserves_index(tmp_path, monkeypatch):
    monkeypatch.setattr(main, "get_llm", lambda: 1 / 0)
    upload("a.txt", "Initial project document")
    original = tmp_path / "b.txt"
    original.write_text("Additional file from CLI")
    main.KnowledgeBase("integration").ingest_file(original)
    before = client.get(root + "/documents").json()
    monkeypatch.setenv("INDEX_VERSION", "future")
    response = client.post(root + "/reindex")
    assert response.status_code == 409 and "b.txt" in response.json()["detail"]
    assert client.get(root + "/documents").json() == before


def test_repeated_run_buttons_reach_groq_sdk(monkeypatch):
    from types import SimpleNamespace
    from unittest.mock import Mock
    from app.agents.llm import GroqClient

    sdk = Mock()
    create = sdk.chat.completions.create
    create.return_value.choices = [SimpleNamespace(message=SimpleNamespace(content="{}"))]
    model = GroqClient("", "openai/gpt-oss-120b", client=sdk)
    monkeypatch.setattr(main, "get_llm", lambda: model)
    assert client.post(root + "/health-score?refresh=true").status_code == 409
    upload("brief.txt", "A pilot rollout is scheduled for Monday.")
    assert create.call_count == 0
    for endpoint, expected in [
        ("/analyze?agent=scope", 1), ("/analyze?agent=risks", 1), ("/analyze?agent=blockers", 1),
        ("/analyze?agent=all&partial=true", 3), ("/documentation", 1),
        ("/health-score?refresh=true", 3),
    ]:
        for _ in range(2):
            create.reset_mock()
            response = client.post(root + endpoint)
            assert response.is_success, response.text
            assert client.get(root + "/dashboard").is_success
            assert create.call_count == expected == int(response.headers["X-Model-Calls"])
    create.reset_mock()
    assert client.post(root + "/health-score").headers["X-Model-Calls"] == "0"
    assert not create.called
