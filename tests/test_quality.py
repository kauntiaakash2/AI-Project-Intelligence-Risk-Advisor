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
