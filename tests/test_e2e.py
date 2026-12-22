import re
import json
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app import main
from app.agents.llm import AgentError
from scripts import e2e_live

client = TestClient(main.app)


class Scripted:
    model = "scripted"

    def generate(self, system, prompt):
        backend = dict(evidence="Riya leads the backend", source="proposal.pdf")
        contract = dict(evidence="blocked on the final API contract", source="meeting_notes.txt")
        delay = dict(evidence="the database migration failed twice", source="meeting_notes.txt")
        owner = dict(evidence="Task: Deployment pipeline | Owner: (blank)", source="tasks.csv")
        reminder = dict(evidence="System sends a reminder email 24 hours before the event.", source="srs.docx")
        action = dict(task="Fix migration", owner="Riya", source="meeting_notes.txt",
                      evidence="Riya to fix the migration")
        if "latest question" in prompt:
            if "project budget" in prompt:
                return '{"answer":"Unknown","citations":[]}'
            citation = backend if "Who leads" in prompt else contract
            return json.dumps(dict(answer=citation["evidence"], citations=[citation]))
        if "Draft user stories" in prompt:
            return json.dumps(dict(user_stories=[dict(story="Send a reminder email", **reminder)],
                                   risk_register=[dict(risk="Migration failed", **delay)], action_items=[action]))
        if "Extract the project's goals" in prompt:
            return json.dumps(dict(responsibilities=[dict(person="Riya", role_or_task="Backend", **backend)]))
        if "Identify risks" in prompt:
            return json.dumps(dict(risks=[dict(description="Deployment has no owner", severity="high", **owner)]))
        actions = [action]
        if e2e_live.NOTE in prompt:
            actions.append(dict(task="Publish accessibility checklist", owner="Meera",
                                evidence=e2e_live.NOTE, source="additional_notes.txt"))
        return json.dumps(dict(action_items=actions, blockers=[dict(description="API contract", **contract)]))


def test_full_flow(monkeypatch, tmp_path, samples):
    monkeypatch.setattr(main, "get_llm", Scripted)
    report = tmp_path / "e2e_report.md"
    pauses = []
    monkeypatch.setattr(e2e_live, "time", SimpleNamespace(sleep=pauses.append))
    assert e2e_live.run(client, "flow", samples, 7, Scripted.model, report) == 0
    assert pauses == [7] * 7
    text = report.read_text()
    assert "scripted" in text and re.search(r"Generate documentation \| PASS \| Verified (\d+)/\1 ", text) and "deleted action absent" in text
    assert e2e_live.run(client, "flow", samples, 0, Scripted.model, report) == 1
    assert "FAIL" in report.read_text() and "empty project" in report.read_text()


@pytest.mark.parametrize("name,content,status", [
    ("bad.exe", b"bad", 400), ("empty.txt", b"", 422), ("bad.pdf", b"invalid", 422),
    ("huge.txt", b"x" * (1024 * 1024 + 1), 413),
], ids=["unsupported", "empty", "corrupt", "oversize"])
def test_upload_errors(monkeypatch, name, content, status):
    monkeypatch.setenv("MAX_UPLOAD_MB", "1")
    assert client.post("/projects/errors/documents", files={"file": (name, content)}).status_code == status
    assert client.get("/projects/errors/documents").json() == []


def test_model_errors(monkeypatch, samples, tmp_path):
    monkeypatch.setenv("LLM_PROVIDER", "groq")
    monkeypatch.setenv("GROQ_API_KEY", "")
    main.KnowledgeBase("errors").ingest_file(samples / "tasks.csv")
    assert client.post("/projects/errors/analyze").status_code == 503

    class Broken(Scripted):
        def generate(self, system, prompt):
            raise AgentError("Provider unavailable")

    monkeypatch.setattr(main, "get_llm", Broken)
    report = tmp_path / "report.md"
    assert e2e_live.run(client, "broken", samples, 0, Broken.model, report) == 1
    assert "HTTP 502 Provider unavailable" in report.read_text()
