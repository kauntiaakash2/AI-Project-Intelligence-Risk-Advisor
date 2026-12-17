import json
from unittest.mock import Mock

import pytest

from scripts import validate_assistant as script


def test_assistant_runs(monkeypatch, samples, tmp_path, capsys):
    kb = script.KnowledgeBase("chat")
    kb.ingest_file(samples / "meeting_notes.txt")
    questions = tmp_path / "questions.json"
    questions.write_text(json.dumps([
        {"question": "Who will fix the migration?", "expect": [["Riya"], ["fix", "repair"]]},
        {"question": "Budget?", "expect": []},
    ]))
    real = {"source": "meeting_notes.txt", "evidence": "Riya to fix the migration"}
    good = json.dumps({"answer": "RIYA will repair it", "citations": [real]})
    invented = json.dumps({"answer": "Unknown", "citations": [dict(real, evidence="Imaginary budget")]})
    model = Mock(model="scripted")
    model.generate.side_effect = [good, '{"answer":"Unknown"}', good, good, invented, invented]
    monkeypatch.setattr(script, "get_llm", lambda: model)
    sleep = Mock()
    monkeypatch.setattr(script.time, "sleep", sleep)
    out = tmp_path / "report.json"
    script.main(["--project", "chat", "--questions", str(questions), "--out", str(out),
                 "--pause", "7", "--runs", "3"])
    report = json.loads(out.read_text())
    assert report["model"] == "scripted"
    assert [r["passed"] for r in report["runs"]] == [2, 1, 1]
    assert report["cited"] == {"min": 0, "max": 1}
    assert not report["runs"][1]["answers"][1]["passed"]
    assert not report["runs"][2]["answers"][0]["grounded"]
    assert "min 1, max 2" in capsys.readouterr().out
    assert [call.args for call in sleep.call_args_list] == [(7,)] * 5


def test_preflight(monkeypatch, samples, capsys):
    monkeypatch.setenv("LLM_PROVIDER", "groq")
    monkeypatch.setenv("GROQ_API_KEY", "")
    for message in ("No documents", "GROQ_API_KEY"):
        with pytest.raises(SystemExit):
            script.main(["--project", "empty"])
        assert message in capsys.readouterr().err
        script.KnowledgeBase("empty").ingest_file(samples / "tasks.csv")


def test_question_set():
    questions = json.loads(script.Path("sample_docs/chat_questions.json").read_text())
    assert len(questions) == 14
    assert sum(bool(q["expect"]) for q in questions) == 10
