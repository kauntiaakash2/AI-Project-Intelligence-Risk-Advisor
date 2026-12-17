import json
from unittest.mock import Mock

from app.agents.schemas import DocumentationResult
from scripts import validate_documentation as script


def test_draft_validation(monkeypatch, samples, tmp_path):
    kb = script.KnowledgeBase("drafts")
    for name in ("proposal.pdf", "meeting_notes.txt"):
        kb.ingest_file(samples / name)
    reply = {
        "user_stories": [
            dict(story="Create an event", acceptance_criteria=["Support event creation"],
                 evidence="event creation, QR-code check-in, email reminders and an admin dashboard",
                 source="proposal.pdf"),
            dict(story="See the admin dashboard", acceptance_criteria=[" "])],
        "risk_register": [
            dict(risk="Migration failure", impact="API delayed", source="meeting_notes.txt",
                 evidence="the database migration failed twice"),
            dict(risk="SMTP approval", source="proposal.pdf", evidence="imaginary quote")],
        "action_items": [dict(task="Fix migration and share API contract", owner="Riya",
                              evidence="Riya to fix the migration", source="meeting_notes.txt")],
    }
    model = Mock(model="scripted")
    model.generate.return_value = json.dumps(reply)
    monkeypatch.setattr(script, "get_llm", lambda: model)
    out = tmp_path / "result.json"
    script.main(["--project", "drafts", "--out", str(out)])
    result = json.loads(out.read_text())
    assert result["model"] == "scripted" and result["verified_rate"] == 3 / 5
    assert result["no_evidence"] == ["user_stories[1]"]
    assert result["unverified"] == ["user_stories[1]", "risk_register[1]"]
    sections = result["sections"]
    assert [s["found"] for s in sections.values()] == [1, 1, 1]
    assert [s["expected"] for s in sections.values()] == [4, 3, 3]
    assert sections["user_stories"]["fields_present"] == {"acceptance_criteria": 1}
    assert sections["risk_register"]["fields_present"] == {"owner": 0, "impact": 1, "mitigation": 0}
    assert sections["action_items"]["fields_present"] == {"owner": 1}


def test_empty_drafts_have_no_rate():
    result = script.validate(DocumentationResult().model_dump(), dict.fromkeys(script.FIELDS, []), "scripted")
    assert result["verified_rate"] is None
