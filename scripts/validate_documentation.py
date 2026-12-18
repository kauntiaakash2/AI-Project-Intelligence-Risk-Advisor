"""Generate drafts once and check verified coverage of the sample answer key."""
import argparse
import json
import sys
from pathlib import Path

if not __package__:
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from scripts.live import confirm, flags

from app.agents.documentation_agent import DocumentationAgent
from app.agents.llm import AgentError, get_llm
from app.rag.pipeline import KnowledgeBase
from scripts.validate_agents import _matches

FIELDS = {"user_stories": ("acceptance_criteria",), "risk_register": ("owner", "impact", "mitigation"),
          "action_items": ("owner",)}


def present(value):
    if isinstance(value, list):
        return any(present(v) for v in value)
    return bool(value and value.strip() and value.strip().casefold() != "unassigned")


def validate(drafts, truth, model):
    report = {"model": model, "sections": {}, "no_evidence": [], "unverified": []}
    total = verified = 0
    for section, fields in FIELDS.items():
        items = drafts[section]
        candidates = []
        for index, item in enumerate(items):
            total += 1
            ref = f"{section}[{index}]"
            if not present(item["evidence"]) or not present(item["source"]):
                report["no_evidence"].append(ref)
            if not item["verified"]:
                report["unverified"].append(ref)
                continue
            verified += 1
            # Evidence often lists every feature. Only score the drafted content.
            candidates.append({k: v for k, v in item.items() if k not in ("source", "evidence", "verified")})
        expected = truth[section]
        missed = [groups for groups in expected if not any(_matches(groups, c) for c in candidates)]
        report["sections"][section] = {
            "expected": len(expected), "found": len(expected) - len(missed), "missed": missed,
            "returned": len(items),
            "fields_present": {key: sum(present(item[key]) and key not in item.get("generated_defaults", []) for item in items) for key in fields},
        }
    report.update(returned=total, verified=verified, verified_rate=verified / total if total else None)
    return report


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--project", required=True)
    parser.add_argument("--truth", type=Path, default=Path("sample_docs/documentation_truth.json"))
    parser.add_argument("--out", type=Path)
    flags(parser)
    args = parser.parse_args(argv)
    try:
        truth = json.loads(args.truth.read_text(encoding="utf-8"))
        kb = KnowledgeBase(args.project)
        if not kb.documents():
            parser.error("Upload the sample documents first.")
        if __name__ == "__main__":
            confirm(args, 1)
        llm = get_llm()
        drafts = DocumentationAgent(kb, llm).run().model_dump()
        report = validate(drafts, truth, llm.model)
        text = json.dumps(report, indent=2)
        if args.out:
            args.out.parent.mkdir(parents=True, exist_ok=True)
            args.out.write_text(text, encoding="utf-8")
        print(text)
    except (ValueError, OSError, AgentError) as exc:
        parser.error(str(exc))


if __name__ == "__main__":
    main()
