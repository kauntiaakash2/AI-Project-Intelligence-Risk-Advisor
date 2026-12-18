from types import SimpleNamespace

from fastapi.testclient import TestClient

from app import main
from app.agents.health import score_project_health
from app.agents.registers import include_registers
from app.insights import save_analysis


def scoped():
    return {"scope": {key: [{"verified": True}] for key in
                      ("goals", "milestones", "deliverables", "responsibilities")},
            "risks": {"risks": []}, "blockers": {"blockers": [], "pending_decisions": []}}


def test_missing_or_rejected_delivery_evidence_is_not_perfect():
    result = scoped()
    assert score_project_health(result)["score"] is None
    result["risks"]["risks"].append({"verified": False, "severity": "high"})
    health = score_project_health(result)
    assert health["industry_score"] is None and "1 unverified" in health["warnings"][0]
    result["risks"]["risks"].clear()
    result["risks"]["coverage"] = {"chunks_shown": 1, "chunks_total": 100}
    assert "only part" in score_project_health(result)["warnings"][0]


def test_recover_saved_registers_without_model_or_snapshot_mutation(monkeypatch):
    monkeypatch.setattr(main, "get_llm", lambda: 1 / 0)
    client = TestClient(main.app)
    root = "/projects/registers"
    files = {
        "status.md": """### R01 — Missing integration contract (High)
Current status: Open; awaiting signature.
### R02 — Missing test devices (Medium)
Current status: Controlled in staging.
### PD-01 — Select rollout date
**Status:** Pending; sponsor review.
### PD-02 — Change log format
**Status:** Proposed only.""",
        "tasks.csv": "Task_ID,Task,Owner,Status\nT-001,Certify integration,Dev,Blocked\nT-002,Prepare test,Dev,Done",
    }
    for name, text in files.items():
        assert client.post(root + "/documents", files={"file": (name, text)}).is_success
    kb = main.KnowledgeBase("registers")
    old = scoped()
    old["risks"]["risks"].append({"verified": False, "description": "Unconfirmed"})
    save_analysis("registers", kb.documents(), old, SimpleNamespace(model="scripted"))
    view = client.get(root + "/dashboard").json()
    health = client.post(root + "/health-score").json()
    assert view["analysis"] == health["analysis"]
    assert health["score"] == view["health"]["score"] == 78  # (100 + 70 + 65) / 3
    assert health["dimensions"]["timeline_risk"]["verified_risks"] == 1
    assert health["dimensions"]["blockers"]["verified_blockers"] == 1
    assert health["dimensions"]["blockers"]["verified_pending_decisions"] == 1
    assert not view["analysis"]["risks"]["risks"][0]["verified"]
    assert include_registers(view["analysis"], kb.store.all_chunks()) == health["analysis"]
    client.post(root + "/documents", files={"file": ("update.txt", "New project status")})
    stale = client.get(root + "/dashboard").json()
    assert stale["stale"] and stale["analysis"] == old


def test_open_status_can_follow_heading_in_next_chunk_but_not_another_file():
    def chunk(name, index, text):
        return dict(metadata=dict(filename=name, chunk_index=index), text=text)

    heading = chunk("a.md", 0, "### R07 — Deployment outage (Medium)")
    status = chunk("b.md", 1, "Current status: Open; monitoring.")
    assert not include_registers(scoped(), [heading, status])["risks"]["risks"]
    status["metadata"]["filename"] = "a.md"
    risk, = include_registers(scoped(), [status, heading])["risks"]["risks"]
    assert risk["severity"] == "medium" and risk["support"][0]["evidence"] == status["text"]


def test_fresh_analysis_supplements_empty_model_results(monkeypatch):
    model = SimpleNamespace(model="scripted", generate=lambda *args: "{}")
    monkeypatch.setattr(main, "get_llm", lambda: model)
    client = TestClient(main.app)
    root = "/projects/fresh"
    text = "### R05 — Potential delivery delay (High)\nCurrent status: Open; awaiting contract."
    client.post(root + "/documents", files={"file": ("progress.md", text)})
    result = client.post(root + "/analyze").json()
    risk, = result["risks"]["risks"]
    assert risk["verified"] and risk["origin"] == "register"
    assert client.get(root + "/dashboard").json()["analysis"] == result
