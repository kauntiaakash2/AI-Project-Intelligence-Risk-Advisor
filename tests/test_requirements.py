from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent


def test_development_requirements_extend_runtime_requirements():
    runtime = (ROOT / "requirements.txt").read_text(encoding="utf-8").lower().splitlines()
    development = (ROOT / "requirements-dev.txt").read_text(encoding="utf-8").lower().splitlines()

    assert development[0] == "-r requirements.txt"
    for package in ("pytest", "httpx", "reportlab"):
        assert any(line.startswith(f"{package}>") for line in development[1:])
        assert not any(line.startswith(f"{package}>") for line in runtime)


def test_readme_uses_development_requirements_for_tests():
    readme = (ROOT / "README.md").read_text(encoding="utf-8")
    tests_section = readme.split("## Tests", 1)[1]

    assert "pip install -r requirements-dev.txt" in readme
    assert "pip install -r requirements-dev.txt" in tests_section
