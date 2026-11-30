import sys

from scripts import ingest_cli, run_agents


def test_ingest_cli_skips_unsupported_extension(monkeypatch, capsys):
    monkeypatch.setattr(sys, "argv", ["ingest_cli", "--project", "cli-test", "--add", "ground_truth.json"])

    assert ingest_cli.main() == 0
    assert capsys.readouterr().out == "[skip] ground_truth.json: unsupported type\n"


def test_ingest_cli_reports_invalid_project_id(monkeypatch, capsys):
    monkeypatch.setattr(sys, "argv", ["ingest_cli", "--project", "../bad"])

    assert ingest_cli.main() == 1
    assert capsys.readouterr().out.startswith("Error: Project ID must be")


def test_run_agents_reports_invalid_project_id(monkeypatch, capsys):
    monkeypatch.setattr(sys, "argv", ["run_agents", "--project", "../bad"])

    assert run_agents.main() == 1
    assert capsys.readouterr().out.startswith("Error: Project ID must be")
