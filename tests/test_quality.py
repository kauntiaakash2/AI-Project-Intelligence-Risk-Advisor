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
