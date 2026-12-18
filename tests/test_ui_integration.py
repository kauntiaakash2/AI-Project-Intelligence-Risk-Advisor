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
