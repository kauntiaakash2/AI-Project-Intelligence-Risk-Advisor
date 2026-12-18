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
