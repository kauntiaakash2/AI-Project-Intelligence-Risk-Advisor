import json

import pytest
from fastapi.testclient import TestClient

from app.agents.assistant import answer_question
from app.agents.documentation_agent import DocumentationAgent
from app.agents.health import score_project_health
from app.main import app
from app.rag.pipeline import KnowledgeBase


QUOTE = "Payment integration is explicitly out of scope for this release."


class FakeLLM:
    def __init__(self, reply):
        self.reply = reply
        self.calls = []

    def generate(self, system, prompt):
        self.calls.append(prompt)
        return self.reply


def test_documentation_agent_generates_structured_grounded_items(tmp_path):
    source = tmp_path / "proposal.txt"
    source.write_text(QUOTE, encoding="utf-8")
    kb = KnowledgeBase("docs")
    kb.ingest_file(source)
    llm = FakeLLM(json.dumps({"user_stories": [{"story": "Do not offer payments",
                                                "evidence": QUOTE, "source": "proposal.txt"}],
                               "risk_register": [{"risk": "Check payments", "evidence": QUOTE,
                                                  "source": "wrong.txt"}],
                               "action_items": []}))

    result = DocumentationAgent(kb, llm).run()

    assert result.user_stories[0].verified is True
    assert result.risk_register[0].verified is False
    assert result.risk_register[0].mitigation is None
    assert result.action_items == []
    assert "risk register" in llm.calls[0].lower()


def test_health_score_uses_only_verified_findings_and_explains_formula():
    yes = {"verified": True}
    no = {"verified": False}
    analysis = {
        "scope": {"goals": [yes], "milestones": [yes], "deliverables": [no],
                  "responsibilities": [yes]},
        "risks": {"risks": [{"verified": True, "severity": "high"},
                            {"verified": False, "severity": "high"}]},
        "blockers": {"blockers": [yes, no], "pending_decisions": [yes]},
    }

    result = score_project_health(analysis)

    assert result["score"] == 70  # (75 + 70 + 65) / 3
    assert result["dimensions"]["timeline_risk"]["verified_risks"] == 1
    assert result["dimensions"]["blockers"]["verified_blockers"] == 1
    assert "heuristic" in result["method"]
    assert score_project_health({})["score"] is None


def test_health_score_uses_document_evidence_for_industry_rubric():
    scope_item = {"verified": True, "evidence": "Students use the campus portal.",
                  "source": "proposal.pdf"}
    analysis = {
        "scope": {field: [scope_item] for field in
                  ("goals", "milestones", "deliverables", "responsibilities")},
        "risks": {"risks": [{"verified": True, "severity": level} for level in
                            ("high", "low", "low")]},
        "blockers": {"blockers": [{"verified": True}] * 2,
                     "pending_decisions": [{"verified": True}]},
    }

    education = score_project_health(analysis)
    software = score_project_health(analysis, industry="software")

    assert education["industry"] == "education"
    assert education["industry_evidence"][0]["source"] == "proposal.pdf"
    assert education["score"] == 67
    assert education["industry_score"] == 70
    assert software["industry_score"] == 66
    assert education["dimensions"]["scope_clarity"]["weight"] == 0.40
    assert "not measured industry peers" in education["comparison_note"]


def test_assistant_checks_citation_filename_and_quote():
    hit = {"text": QUOTE, "metadata": {"filename": "proposal.txt", "chunk_index": 0}}

    class KB:
        def retrieve(self, query, k):
            return [hit]

    valid = FakeLLM(json.dumps({"answer": "Payments are out of scope.",
                                "citations": [{"source": "proposal.txt", "evidence": QUOTE}]}))
    result = answer_question(KB(), valid, "Are payments in scope?",
                             [{"role": "user", "content": "Tell me about scope"}])
    assert result["grounded"] is True
    assert result["citations"] == [{"source": "proposal.txt", "evidence": QUOTE}]
    assert "Tell me about scope" in valid.calls[0]

    wrong_source = FakeLLM(json.dumps({"answer": "Payments are in scope.",
                                       "citations": [{"source": "other.txt", "evidence": QUOTE}]}))
    rejected = answer_question(KB(), wrong_source, "Are payments in scope?")
    assert rejected["grounded"] is False
    assert rejected["citations"] == []
    assert "couldn't verify" in rejected["answer"]


@pytest.mark.parametrize("filename,quote", [
    ("proposal.pdf", "Payment integration is explicitly out of scope for this release."),
    ("srs.docx", "Organizers can create an event with title, date, venue and capacity."),
    ("meeting_notes.txt", "Riya to fix the migration and share the API contract by 21 November."),
    ("tasks.csv", "Task: Email reminder service | Owner: (blank)"),
])
def test_assistant_retrieves_and_cites_each_sample_format(samples, filename, quote):
    kb = KnowledgeBase("chat_samples")
    for name in ("proposal.pdf", "srs.docx", "meeting_notes.txt", "tasks.csv"):
        kb.ingest_file(samples / name)
    llm = FakeLLM(json.dumps({"answer": quote,
                              "citations": [{"source": filename, "evidence": quote}]}))

    result = answer_question(kb, llm, quote)

    assert result["grounded"] is True
    assert result["citations"][0]["source"] == filename


def test_milestone3_api_routes_are_offline(tmp_path, monkeypatch):
    source = tmp_path / "proposal.txt"
    source.write_text(QUOTE, encoding="utf-8")
    KnowledgeBase("m3").ingest_file(source)

    def fake_reply(system, prompt):
        if "latest question" in prompt:
            return json.dumps({"answer": "Payments are out of scope.",
                               "citations": [{"source": "proposal.txt", "evidence": QUOTE}]})
        return json.dumps({"user_stories": [{"story": "Exclude payments", "evidence": QUOTE,
                                             "source": "proposal.txt"}]})

    class ReplyLLM:
        def generate(self, system, prompt):
            return fake_reply(system, prompt)

    monkeypatch.setattr("app.main.get_llm", ReplyLLM)
    monkeypatch.setattr("app.main.run_agents", lambda kb, llm: {
        "scope": {"goals": [{"verified": True}]}, "risks": {"risks": []},
        "blockers": {"blockers": [], "pending_decisions": []},
    })
    client = TestClient(app)

    docs = client.post("/projects/m3/documentation")
    assert docs.status_code == 200 and docs.json()["user_stories"][0]["verified"]
    health = client.post("/projects/m3/health-score")
    assert health.status_code == 200 and health.json()["score"] == 75
    assert health.json()["documents"][0]["filename"] == "proposal.txt"
    assert health.json()["analysis"]["scope"]["goals"] == [{"verified": True}]
    assert client.post("/projects/m3/health-score?industry=education").json()["industry"] == "education"
    assert client.post("/projects/m3/health-score?industry=unknown").status_code == 400
    answer = client.post("/projects/m3/ask", json={"question": QUOTE})
    assert answer.status_code == 200 and answer.json()["grounded"]
    assert client.post("/projects/m3/ask", json={"question": ""}).status_code == 422
    assert client.post("/projects/empty/documentation").json()["not_found"]
    empty = client.post("/projects/empty/health-score").json()
    assert empty["score"] is None and empty["documents"] == [] and empty["analysis"] == {}
