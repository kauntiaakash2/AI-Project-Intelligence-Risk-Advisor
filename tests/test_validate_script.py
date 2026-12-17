import json
from pathlib import Path

from scripts.validate_agents import validate

TRUTH = json.loads((Path(__file__).parent.parent / "sample_docs" / "ground_truth.json").read_text())


def test_validator_scores_recall_and_flags_unverified():
    output = {"blockers": {"pending_decisions": [
        {"description": "Choose PostgreSQL or SQLite", "evidence": "x", "verified": False}]}}
    rep = validate(output, TRUTH)
    assert rep["blockers.pending_decisions"]["found"] == 1
    assert rep["blockers.pending_decisions"]["unverified_evidence"] == 1
    assert rep["scope.goals"]["found"] == 0               # nothing returned for goals


def test_model_provenance(monkeypatch, tmp_path, capsys, samples):
    import sys
    from unittest.mock import Mock
    from scripts import run_agents, validate_agents
    run_agents.KnowledgeBase("model").ingest_file(samples / "meeting_notes.txt")
    model = Mock(model="scripted")
    model.generate.return_value = "{}"
    monkeypatch.setattr(run_agents, "get_llm", lambda: model)
    out = tmp_path / "agents.json"
    monkeypatch.setattr(sys, "argv", ["agents", "--project", "model", "--out", str(out)])
    assert run_agents.main() == 0
    assert json.loads(out.read_text())["_model"] == "scripted"
    capsys.readouterr()
    assert validate_agents.main(["validate", str(out), "sample_docs/ground_truth.json"]) == 0
    assert "Model: scripted" in capsys.readouterr().out
