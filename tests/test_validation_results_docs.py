from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent


def test_validation_results_report_only_supplied_counts_and_caveat():
    results = (ROOT / "docs/validation_results.md").read_text(encoding="utf-8")
    readme = (ROOT / "README.md").read_text(encoding="utf-8")

    assert "PDF, DOCX, TXT, and CSV" in results
    assert "19 expected items" in results
    assert results.count("18 of 19 (95%)") == 3
    assert "0 of 27 returned items" in results
    assert "0 of 33 returned items" in results
    assert "0 of 22 returned items" in results
    assert "A different expected item was missed in each run." in results
    assert "not its general accuracy" in results
    assert "LLM output varies slightly between runs." in results
    assert "[docs/validation_results.md](docs/validation_results.md)" in readme
