"""Compare saved agent output against the hand-written answer key (Milestone 2, Task 4).

  python -m scripts.run_agents --live --yes --project demo --out outputs/demo.json
  python -m scripts.validate_agents outputs/demo.json sample_docs/ground_truth.json

Reports, per section: expected items found (recall), extra items, and how many returned items
have an evidence quote that could NOT be found in the documents (possible hallucinations).
"""
import json
import sys
from pathlib import Path


def _text(item: dict) -> str:
    return json.dumps(item, ensure_ascii=False).lower()


def _matches(expected: list[list[str]], item: dict) -> bool:
    t = _text(item)
    return all(any(alt.lower() in t for alt in group) for group in expected)


def validate(output: dict, truth: dict) -> dict:
    report = {}
    for key, expected_items in truth.items():
        if key.startswith("_"):
            continue
        agent, section = key.split(".")
        items = output.get(agent, {}).get(section, [])
        found = [any(_matches(exp, it) for it in items) for exp in expected_items]
        matched_returned = sum(any(_matches(exp, it) for exp in expected_items) for it in items)
        report[key] = {
            "expected": len(expected_items),
            "found": sum(found),
            "missed": [expected_items[i] for i, f in enumerate(found) if not f],
            "returned": len(items),
            "extra_unmatched": len(items) - matched_returned,
            "unverified_evidence": sum(1 for it in items if not it.get("verified")),
        }
    return report


def main(argv: list[str]) -> int:
    if len(argv) != 3:
        print(__doc__)
        return 2
    output = json.loads(Path(argv[1]).read_text(encoding="utf-8"))
    truth = json.loads(Path(argv[2]).read_text(encoding="utf-8"))
    report = validate(output, truth)
    print("Model:", output.get("_model", "unrecorded"))
    tot_e = tot_f = tot_u = tot_r = 0
    print(f"{'section':<28}{'found':>8}{'returned':>10}{'extra':>7}{'unverified':>12}")
    for key, r in report.items():
        print(f"{key:<28}{r['found']:>3}/{r['expected']:<4}{r['returned']:>10}{r['extra_unmatched']:>7}{r['unverified_evidence']:>12}")
        tot_e += r["expected"]; tot_f += r["found"]; tot_u += r["unverified_evidence"]; tot_r += r["returned"]
        for m in r["missed"]:
            print(f"    missed: {m}")
    print(f"\nRecall: {tot_f}/{tot_e} = {tot_f / tot_e:.0%}")
    print(f"Unverified evidence: {tot_u}/{tot_r} returned items")
    print("Note: 'extra' items are not necessarily wrong. Read them and judge manually.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
