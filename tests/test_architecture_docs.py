from pathlib import Path


ARCHITECTURE = Path(__file__).resolve().parent.parent / "docs" / "ARCHITECTURE.md"


def test_architecture_documents_current_api_and_ingestion_behavior():
    content = ARCHITECTURE.read_text(encoding="utf-8")

    assert "Milestones 1–4" in content
    assert "`/projects/{id}/analyze`" in content
    assert "`/projects/{id}/documentation`" in content
    assert "`/projects/{id}/health-score`" in content
    assert "`/projects/{id}/ask`" in content
    assert "`/projects/{id}/dashboard`" in content
    assert "`/projects/{id}/insights/refresh`" in content
    assert "`/settings/llm`" in content
    assert "`/health`" in content
    assert "app/static/" in content
    assert "1–50 letters, digits, underscores, or hyphens" in content
    assert "older indexed versions" in content
    assert "duplicate hits" in content
    assert "`X-Admin-Token`" in content
    assert "HTTP 413" in content
    assert "No auth on the API (add before any shared deployment)." not in content


def test_technical_reference_matches_api_and_settings():
    from dataclasses import fields
    from app.config import Settings
    from app.main import app

    reference = (ARCHITECTURE.parent / "TECHNICAL_DOCUMENTATION.md").read_text()
    for path, methods in app.openapi()["paths"].items():
        for method in methods:
            assert f"| {method.upper()} | `{path}` |" in reference
    for field in fields(Settings):
        assert f"| {field.name.upper()} |" in reference
