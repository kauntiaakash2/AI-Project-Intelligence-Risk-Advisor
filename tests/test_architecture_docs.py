from pathlib import Path


ARCHITECTURE = Path(__file__).resolve().parent.parent / "docs" / "ARCHITECTURE.md"


def test_architecture_documents_current_api_and_ingestion_behavior():
    content = ARCHITECTURE.read_text(encoding="utf-8")

    assert "Milestones 1–3" in content
    assert "`/projects/{id}/analyze`" in content
    assert "`/projects/{id}/documentation`" in content
    assert "`/projects/{id}/health-score`" in content
    assert "`/projects/{id}/ask`" in content
    assert "`/settings/llm`" in content
    assert "`/health`" in content
    assert "app/static/" in content
    assert "1–50 letters, digits, underscores, or hyphens" in content
    assert "older indexed versions" in content
    assert "duplicate hits" in content
    assert "`X-Admin-Token`" in content
    assert "HTTP 413" in content
    assert "No auth on the API (add before any shared deployment)." not in content
