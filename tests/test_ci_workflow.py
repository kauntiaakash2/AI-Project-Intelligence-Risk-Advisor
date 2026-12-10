from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent


def test_ci_runs_offline_tests_for_supported_python_versions():
    workflow = (ROOT / ".github/workflows/ci.yml").read_text(encoding="utf-8")

    assert "push:" in workflow
    assert "pull_request:" in workflow
    assert 'python-version: ["3.10", "3.12"]' in workflow
    assert "EMBEDDING_BACKEND: hash" in workflow
    assert "grep -v '^sentence-transformers' requirements.txt" in workflow
    assert "tail -n +2 requirements-dev.txt" in workflow
    assert "python -m pytest -q" in workflow


def test_readme_links_to_ci_status_badge():
    readme = (ROOT / "README.md").read_text(encoding="utf-8")

    assert "actions/workflows/ci.yml/badge.svg" in readme
