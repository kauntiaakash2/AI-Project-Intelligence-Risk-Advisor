import pytest

from scripts.diagnose_quality import classify, extract, Script, check_live
from scripts.eval_retrieval import parser_for, run
from scripts.make_large_corpus import generate


def test_attribution():
    fact = dict(section="action_items", source="plan", evidence="Ana will check the charts.", owner="Ana")
    hit = dict(metadata={"filename":"plan"}, text=fact["evidence"])
    row = dict(fact, verified=True)
    assert classify(fact, [], []) == "RETRIEVAL MISS"
    assert classify(fact, [hit], []) == "EXTRACTION MISS"
    assert classify(fact, [hit], [("risks", row)]) == "WRONG SECTION"
    for override, status in [({}, "PASS"), (dict(owner="Dan"), "FIELD ERROR"),
                             (dict(verified=False), "VERIFICATION MISS")]:
        assert classify(fact, [hit], [("action_items", {**row, **override})]) == status


def test_oracle_and_confirmation(tmp_path):
    generate(tmp_path)
    args = parser_for("", True).parse_args(["--corpus",str(tmp_path)])
    def probe(kb, chunks, facts, args):
        model = Script(facts)
        assert not model.calls
        extract(kb, chunks, facts, model, True)
        assert len(model.calls) == 3
        return {}
    run(args, probe)
    args.live = True
    with pytest.raises(SystemExit):
        check_live(args, 3)


def test_hybrid_ranking_and_budget():
    from app.rag.context import bm25, rrf, select
    scores = bm25(["Ada assigned", "TBD TBD", "TBD assigned"], "TBD")
    assert scores[1] > scores[2] > scores[0] == 0
    assert rrf([["a", "b"], ["b"]]).most_common(1)[0][0] == "b"
    chunks = [dict(chunk_id=i, text=text, metadata=dict(filename=file, chunk_index=i))
              for i,(file,text) in enumerate([("a","same text"), ("a","same text"),
                                              ("a","unique idea"), ("b","other file")])]
    ranks = {0:1, 1:.95, 2:.8, 3:0}
    assert [c["chunk_id"] for c in select(chunks,ranks,6)] == [0,2,3]
    assert [c["chunk_id"] for c in select(chunks,ranks,6,False)] == [0,1,3]
    assert len(select(chunks,ranks,8)) == 4
    short = select(chunks,ranks,2)
    assert len(short) == 2 and all(len(h["text"].split()) == 1 for h in short)


def test_full_context_and_csv(samples, monkeypatch):
    from app.rag.pipeline import KnowledgeBase, embedding_text
    from app.rag.context import context, format_hits, kind, assistant_queries
    kb = KnowledgeBase("whole")
    kb.ingest_file(samples/"tasks.csv")
    monkeypatch.setattr(kb,"retrieve",lambda *args: pytest.fail("unnecessary search"))
    hits, all_chunks = context(kb,["tasks"],3)
    prompt = format_hits(hits,all_chunks,True)
    assert "task|owner|due|status" in prompt and '"unowned": 2' in prompt
    assert "task list" in embedding_text(hits[0]["text"], hits[0]["metadata"])
    assert kind("notes.txt","Attendees: Alex") == "meeting notes"
    assert len(assistant_queries("Who owns the deadline?")) == 3


def test_reindex_and_warning(monkeypatch, samples):
    from app.rag.pipeline import KnowledgeBase
    from scripts.reindex import main
    kb = KnowledgeBase("older")
    monkeypatch.setenv("QUERY_VERSION","legacy")
    kb.ingest_file(samples/"proposal.pdf")
    monkeypatch.setenv("QUERY_VERSION","hybrid")
    assert "Reindex" in kb.ingest_file(samples/"tasks.csv").warnings[-1]
    before = kb.documents()
    main(["--project","older","--source",str(samples),"--yes"])
    assert all(d["index_version"] != "legacy" for d in kb.documents())
    assert kb.documents()[0]["uploaded_at"] == before[0]["uploaded_at"]


def test_prompt_contract():
    from app.agents.prompts import ROLES, system
    for name in ROLES:
        text = system(name)
        assert "Definitions" in text and "blocker > pending decision > action item > risk" in text
        assert "conflict=true" in text and "20 to 200" in text and "Example:" in text
        assert "Riya" not in text and "SMTP" not in text


def test_field_grounding_and_labels():
    from datetime import date
    from app.agents.evidence import verify
    from app.agents.schemas import RiskResult, ScopeResult
    quote = "Ana owns launch due 2026-01-01. Approval may delay launch."
    hits = [dict(metadata=dict(filename="a", chunk_index=1), text=quote)]
    row = dict(source="a",evidence=quote,description="Slip",severity="low")
    result = RiskResult(risks=[dict(row, owner="Ghost", due_date="2026-01-01"),
                               dict(row, source="b")])
    verify(result,hits,date(2026,2,1))
    first, other = result.risks
    assert first.verified and not first.owner and first.field_unverified == ["owner"]
    assert first.severity == "high" and first.suggested_severity == "low"
    assert first.category == "dependency" and first.overdue and not other.verified
    scope = ScopeResult(responsibilities=[dict(row,person="An",role_or_task="Other")],
                        milestones=[dict(row,name="launch",due_date="2030-01-01")])
    verify(scope,hits,date.today())
    assert scope.responsibilities[0].person is None and scope.milestones[0].due_date is None


def test_saved_drafts_and_free_health(tmp_path, monkeypatch):
    import json
    from unittest.mock import Mock
    from app import main
    from app.insights import save_analysis
    path = tmp_path/"notes.txt"
    quote = "Provide a ticket kiosk with offline access."
    risk = "Power failures may delay delivery."
    path.write_text(quote+" "+risk)
    kb = main.KnowledgeBase("quality")
    kb.ingest_file(path)
    model = Mock(model="scripted")
    monkeypatch.setattr(main,"get_llm",lambda:model)
    item = dict(source=path.name,verified=True,evidence=quote)
    analysis = dict(scope=dict(deliverables=[dict(item,name="ticket kiosk")]),
                    risks=dict(risks=[dict(item,evidence=risk,description="Power",severity="medium")]))
    save_analysis("quality",kb.documents(),analysis,model)
    assert main.project_health_score("quality")["score"] == main.project_dashboard("quality")["health"]["score"]
    assert model.generate.call_count == 0
    model.generate.return_value = json.dumps(dict(risk_register=[dict(item,evidence=risk,risk="Contradiction",
                                                            likelihood=4,impact_rating=2,score=900)]))
    docs = main.generate_documentation("quality")
    assert model.generate.call_count == 1 and "Verified saved findings" in model.generate.call_args.args[1]
    story = docs.user_stories[0]
    assert story.verified and story.drafted and story.story.startswith("As a team member I want")
    assert len(story.acceptance_criteria) == 2
    entry = docs.risk_register[0]
    assert entry.risk == "Power" and entry.score == 8 and entry.severity == "medium" and entry.drafted


def test_assistant_refusal_and_numbers(tmp_path):
    from app.agents.assistant import answer_question
    from app.rag.pipeline import KnowledgeBase
    from unittest.mock import Mock
    import json
    kb = KnowledgeBase("questions")
    path = tmp_path/"plan.txt"
    path.write_text("The team will review 30 requests.")
    kb.ingest_file(path)
    model = Mock()
    model.generate.return_value = '{"answer":"Unknown"}'
    assert "do not contain" in answer_question(kb, model, "Budget?")["answer"]
    model.generate.return_value = json.dumps(dict(answer="900 requests",citations=[
        dict(evidence=path.read_text(),source=path.name)]))
    assert "verify" in answer_question(kb, model, "How many?")["answer"]
    assert model.generate.call_count == 2


def test_precedence_and_stable_merge():
    from app.agents.evidence import canonicalize, consolidate
    from app.agents.schemas import ScopeResult
    row = dict(verified=True, source="notes", evidence="Archive unavailable until repairs.",description="Repairs")
    results = consolidate({"risks":{"risks":[row]}, "blockers":{"blockers":[row],"pending_decisions":[row]}})
    assert results["risks"]["risks"] == results["blockers"]["pending_decisions"] == []
    people = [dict(row,person="Lee",role_or_task=role,evidence="Lee owns "+role) for role in ("design","QA")]
    dates = [dict(row,name="Launch",due_date=d,evidence="Launch due "+d) for d in ("1 May","5 May")]
    a = ScopeResult(responsibilities=people,milestones=dates,goals=[row,row])
    b = ScopeResult(responsibilities=people[::-1],milestones=dates[::-1],goals=[row])
    canonicalize(a)
    canonicalize(b)
    assert a == b and len(a.goals) == len(a.responsibilities) == 1
    assert a.responsibilities[0].support and len(a.milestones) == 2 and all(x.conflict for x in a.milestones)


def test_stability_and_seed():
    from scripts.stability_check import compare
    from tests.test_agents import _FakeGroq
    from app.agents.llm import GroqClient
    fake = _FakeGroq()
    GroqClient("fake","test",client=fake).generate("sys","user")
    assert fake.requests[0]["seed"] == 7
    def result(*names):
        return {"scope":{"goals":[dict(description=name,verified=True) for name in names]}}
    report = compare([result("a","b"),result("b","c")])["scope.goals"]
    assert report == {"pairwise_jaccard":[1/3],"always_present":["b"]}


def test_window_confirmation_and_partial_failure(monkeypatch):
    from unittest.mock import Mock
    from fastapi.testclient import TestClient
    from app import main
    from app.agents.llm import AgentError
    client = TestClient(main.app)
    base = "/projects/window"
    model = Mock(model="scripted")
    model.generate.return_value = "{}"
    monkeypatch.setattr(main,"get_llm",lambda:model)
    for name in ("alpha","beta"):
        client.post(base+"/documents",files={"file":(name+".txt", name+" will arrange delivery tomorrow.")})
    assert client.get(base+"/analysis-plan").json()["calls"] == 0
    monkeypatch.setenv("AGENT_MAX_CONTEXT_WORDS","6")
    monkeypatch.setenv("AGENT_MAP_REDUCE","true")
    assert client.get(base+"/analysis-plan").json() == {"windows":2,"calls":6}
    assert client.post(base+"/analyze?confirmed_calls=3").status_code == 409
    assert model.generate.call_count == 0
    assert client.post(base+"/analyze?confirmed_calls=6").status_code == 200
    old = client.get(base+"/dashboard").json()
    assert model.generate.call_count == 6 and old["analysis"]
    model.generate.side_effect = ["{}", AgentError("quota"), "{}"]
    partial = client.post(base+"/analyze?partial=true").json()
    assert partial["_failures"] == {"risks":"quota"} and "blockers" in partial
    assert client.get(base+"/dashboard").json() == old
    assert model.generate.call_count == 9


def test_live_guard(capsys):
    from scripts.live import confirm
    from argparse import Namespace
    for live, yes in [(False,False),(True,False),(False,True)]:
        with pytest.raises(SystemExit):
            confirm(Namespace(live=live,yes=yes),9)
    assert "9" in capsys.readouterr().out


def test_prompts_and_metrics(samples, monkeypatch):
    from scripts.eval_retrieval import evaluate, parser_for, run
    args = parser_for("").parse_args(["--strategy","hybrid"])
    result = run(args, evaluate)
    for name in ["scope","risks","blockers","documentation","assistant"]:
        assert result[name]["tokens"] < 8000
    assert result["scope"]["recall"] == 1 and not result["scope"]["query_matches"]
    monkeypatch.setenv("AGENT_FULL_CONTEXT_WORDS","1")
    report = run(args, evaluate)
    assert len(report["scope"]["query_matches"]) >= 6


def test_partial_coverage_and_neighbor(monkeypatch, tmp_path):
    from app.rag.context import select
    from app.rag.pipeline import KnowledgeBase
    from app.agents.scope_agent import ScopeAgent
    from scripts.eval_retrieval import Recorder
    hits = [dict(metadata=dict(filename="a",chunk_index=i), text=str(i), chunk_id=i)
            for i in range(4)]
    assert [h["chunk_id"] for h in select(hits, {0:1,1:0,2:.7,3:.8},3)] == [0,2,3]
    kb = KnowledgeBase("gaps")
    p = tmp_path/"notes.txt"
    p.write_text(" ".join(str(i) for i in range(200)))
    kb.ingest_file(p)
    monkeypatch.setenv("AGENT_MAX_CONTEXT_WORDS","100")
    model = Recorder()
    result = ScopeAgent(kb,model).run()
    assert "Partial coverage" in result.not_found[-1]
    assert "Chunks shown:" in model.prompts[0]


def test_csv_field_boundaries_and_status_facts(samples):
    from app.agents.evidence import verify
    from app.agents.schemas import BlockerResult
    from app.rag.pipeline import KnowledgeBase
    from app.rag.context import facts
    from datetime import date
    kb = KnowledgeBase("tables")
    kb.ingest_file(samples/"tasks.csv")
    rows = kb.store.all_chunks()
    item = dict(task="Events API",owner="Arjun",source="tasks.csv",
                evidence="Task: Events API | Owner: Riya")
    result = BlockerResult(action_items=[item])
    verify(result,rows,date(2027,1,1))
    assert result.action_items[0].verified and result.action_items[0].owner is None
    assert facts(rows,date(2027,1,1)) == dict(
        statuses={"done":1,"in progress":2,"not started":3},overdue=5,unowned=2)


def test_conflict_needs_both_sources(tmp_path):
    import json
    from unittest.mock import Mock
    from app.agents.assistant import answer_question
    from app.rag.pipeline import KnowledgeBase
    kb = KnowledgeBase("conflicting")
    citations = []
    for day in (12,15):
        p = tmp_path/f"notes{day}.txt"
        p.write_text(f"Public launch is due {day} December.")
        kb.ingest_file(p)
        citations.append(dict(source=p.name,evidence=p.read_text()))
    model = Mock()
    for count in (1,2):
        model.generate.return_value = json.dumps(dict(conflict=True,answer="12 or 15 December.",
                                                      citations=citations[:count]))
        assert answer_question(kb,model,"When is launch?")["grounded"] == (count == 2)
    assert model.generate.call_count == 2
