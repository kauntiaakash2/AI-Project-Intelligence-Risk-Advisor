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
