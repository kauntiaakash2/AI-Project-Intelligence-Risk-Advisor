import datetime as dt
import json

import pytest
from fastapi.testclient import TestClient

from app.agents import runner
from app.agents.llm import AgentError
from app.agents.risk_agent import RiskAgent
from app.agents.schemas import ScopeResult
from app.agents.scope_agent import ScopeAgent
from app.agents.blocker_agent import BlockerAgent
from app.main import app
from app.rag.pipeline import KnowledgeBase


class FakeLLM:
    """Returns queued replies (or calls a function) and records every prompt."""
    def __init__(self, replies):
        self.replies, self.calls = replies, []

    def generate(self, system, prompt):
        self.calls.append((system, prompt))
        if callable(self.replies):
            return self.replies(system, prompt)
        return self.replies.pop(0)


@pytest.fixture
def kb(samples):
    k = KnowledgeBase("agents")
    for n in ["proposal.pdf", "srs.docx", "meeting_notes.txt", "tasks.csv"]:
        k.ingest_file(samples / n)
    return k


REAL = "Payment integration is explicitly out of scope for this release."
FAKE = "The project will also support cryptocurrency payments."


def test_evidence_verified_by_code_not_model(kb):
    reply = json.dumps({"out_of_scope": [
        {"description": "Payments", "evidence": REAL, "source": "proposal.pdf", "verified": True},
        {"description": "Crypto", "evidence": FAKE, "source": "proposal.pdf", "verified": True}]})
    result = ScopeAgent(kb, FakeLLM([reply])).run()
    flags = {i.description: i.verified for i in result.out_of_scope}
    assert flags == {"Payments": True, "Crypto": False}      # model's own "verified": true ignored


def test_fenced_json_accepted(kb):
    result = ScopeAgent(kb, FakeLLM(["```json\n{\"goals\": []}\n```"])).run()
    assert result.goals == []


def test_retry_once_on_invalid_json(kb):
    llm = FakeLLM(["not json at all", '{"goals": []}'])
    ScopeAgent(kb, llm).run()
    assert len(llm.calls) == 2
    assert "previous reply was invalid" in llm.calls[1][1]


def test_fails_after_second_invalid_reply(kb):
    with pytest.raises(AgentError):
        ScopeAgent(kb, FakeLLM(["nope", "still nope"])).run()


def test_schema_mismatch_triggers_retry(kb):
    llm = FakeLLM(['{"milestones": [{"due_date": "x"}]}', '{"milestones": []}'])   # name missing
    ScopeAgent(kb, llm).run()
    assert len(llm.calls) == 2


def test_empty_kb_makes_no_llm_call():
    llm = FakeLLM([])
    result = ScopeAgent(KnowledgeBase("empty"), llm).run()
    assert llm.calls == [] and result.not_found


def test_context_deduplicated_and_labelled(kb):
    llm = FakeLLM(['{}'])
    ScopeAgent(kb, llm).run()
    prompt = llm.calls[0][1]
    assert prompt.count("### meeting_notes.txt (chunk 0)") == 1
    assert "Today's date:" in prompt


def test_risk_agent_gets_date_and_scope(kb):
    scope = ScopeResult.model_validate({"milestones": [{"name": "Beta", "due_date": "15 December"}]})
    llm = FakeLLM(['{"risks": []}'])
    RiskAgent(kb, llm, scope=scope, today=dt.date(2026, 12, 1)).run()
    prompt = llm.calls[0][1]
    assert "2026-12-01" in prompt and "Beta" in prompt


def test_severity_normalised(kb):
    reply = json.dumps({"risks": [{"description": "x", "severity": "CRITICAL!!", "evidence": "", "source": ""}]})
    assert RiskAgent(kb, FakeLLM([reply])).run().risks[0].severity == "medium"


def test_blocker_agent_parses_all_sections(kb):
    reply = json.dumps({
        "action_items": [{"task": "Fix migration", "owner": "Riya", "due_date": "21 November",
                          "evidence": "Riya to fix the migration and share the API contract by 21 November.",
                          "source": "meeting_notes.txt"}],
        "pending_decisions": [{"description": "PostgreSQL vs SQLite", "evidence": "Decision pending: whether to use PostgreSQL or stay on SQLite for the beta.",
                               "source": "meeting_notes.txt"}]})
    r = BlockerAgent(kb, FakeLLM([reply])).run()
    assert r.action_items[0].owner == "Riya" and r.action_items[0].verified
    assert r.pending_decisions[0].verified


def test_runner_passes_scope_to_risks(kb):
    def reply(system, prompt):
        if "who is responsible for what" in prompt:
            return '{"milestones": [{"name": "Beta launch", "due_date": "15 December"}]}'
        if "risks to on-time delivery" in prompt:
            assert "Beta launch" in prompt
            return '{"risks": []}'
        return '{}'
    out = runner.run_agents(kb, FakeLLM(reply), "all")
    assert set(out) == {"scope", "risks", "blockers"}


def test_runner_unknown_agent(kb):
    with pytest.raises(AgentError):
        runner.run_agents(kb, FakeLLM([]), "nonsense")


def test_analyze_endpoint(kb, monkeypatch):
    import app.main as m
    monkeypatch.setattr(m, "get_llm", lambda: FakeLLM(lambda s, p: "{}"))
    client = TestClient(app)
    r = client.post("/projects/agents/analyze?agent=scope")
    assert r.status_code == 200 and "scope" in r.json()
    assert client.post("/projects/agents/analyze?agent=bad").status_code == 400


def test_analyze_without_api_key_503(monkeypatch):
    monkeypatch.setenv("LLM_PROVIDER", "groq")
    monkeypatch.setenv("GROQ_API_KEY", "")
    r = TestClient(app).post("/projects/x/analyze")
    assert r.status_code == 503 and "GROQ_API_KEY" in r.json()["detail"]


def test_provider_selection(monkeypatch):
    from app.agents.llm import GroqClient, LLMConfigError, get_llm
    monkeypatch.setenv("LLM_PROVIDER", "groq")
    monkeypatch.setenv("GROQ_API_KEY", "gsk_fake")
    assert isinstance(get_llm(), GroqClient)
    monkeypatch.setenv("LLM_PROVIDER", "nonsense")
    with pytest.raises(LLMConfigError):
        get_llm()


class _FakeGroq:
    """Mimics groq.Groq().chat.completions.create(...)"""
    def __init__(self, fail_first=0):
        self.requests, self.fail_first = [], fail_first
        self.chat = type("C", (), {"completions": self})()

    def create(self, **kw):
        self.requests.append(kw)
        if len(self.requests) <= self.fail_first:
            raise RuntimeError("Error code: 429 - rate limit reached")
        msg = type("M", (), {"content": '{"goals": []}'})()
        return type("R", (), {"choices": [type("Ch", (), {"message": msg})()]})()


def test_groq_client_request_shape():
    from app.agents.llm import GroqClient
    fake = _FakeGroq()
    out = GroqClient("k", "llama-3.3-70b-versatile", client=fake).generate("SYS", "USER")
    req = fake.requests[0]
    assert out == '{"goals": []}'
    assert req["response_format"] == {"type": "json_object"} and req["temperature"] == 0
    assert [m["role"] for m in req["messages"]] == ["system", "user"]


def test_groq_client_retries_rate_limit(monkeypatch):
    import app.agents.llm as llm_mod
    monkeypatch.setattr(llm_mod.time, "sleep", lambda s: None)
    fake = _FakeGroq(fail_first=1)
    assert llm_mod.GroqClient("k", "m", client=fake).generate("s", "u") == '{"goals": []}'
    assert len(fake.requests) == 2


def test_groq_client_gives_up_on_non_transient_error(monkeypatch):
    import app.agents.llm as llm_mod
    fake = _FakeGroq(fail_first=5)
    fake.create = lambda **kw: (_ for _ in ()).throw(RuntimeError("invalid api key"))
    with pytest.raises(AgentError):
        llm_mod.GroqClient("k", "m", client=fake).generate("s", "u")
