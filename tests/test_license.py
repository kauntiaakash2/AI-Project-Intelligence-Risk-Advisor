from pathlib import Path


def test_license_is_mit_and_names_repository_owner():
    license_text = (Path(__file__).resolve().parent.parent / "LICENSE").read_text(encoding="utf-8")

    assert license_text.startswith("MIT License\n")
    assert "Copyright (c) 2026 Akash Agarwal" in license_text
    assert "Permission is hereby granted, free of charge" in license_text
