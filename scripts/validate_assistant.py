"""Check grounded answers and refusals against the sample question set."""
import argparse
import json
import time
import sys
from pathlib import Path

if not __package__:
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from scripts.live import confirm, flags

from app.agents.assistant import answer_question
from app.agents.llm import AgentError, get_llm
from app.rag.pipeline import KnowledgeBase


def evaluate(kb, llm, questions, runs, pause):
    results = []
    for _ in range(runs):
        rows = []
        for spec in questions:
            if pause and (results or rows):
                time.sleep(pause)
            reply = answer_question(kb, llm, spec["question"])
            groups = spec["expect"]
            answer = reply["answer"].casefold()
            matched = all(any(word.casefold() in answer for word in group) for group in groups)
            passed = reply["grounded"] and matched if groups else not reply["grounded"]
            cited = any(word.casefold() in citation["evidence"].casefold()
                        for citation in reply["citations"] for group in groups for word in group)
            rows.append(dict(question=spec["question"], passed=passed, cited=cited, **reply))
        results.append({"passed": sum(r["passed"] for r in rows),
                        "cited": sum(r["cited"] for r in rows), "answers": rows})
    report = {"model": llm.model, "runs": results, "total": len(questions),
              "answerable": sum(bool(q["expect"]) for q in questions)}
    for key in ("passed", "cited"):
        values = [r[key] for r in results]
        report[key] = {"min": min(values), "max": max(values)}
    return report


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--project", required=True)
    parser.add_argument("--questions", type=Path, default=Path("sample_docs/chat_questions.json"))
    parser.add_argument("--runs", type=int, default=1)
    parser.add_argument("--pause", type=float, default=0)
    parser.add_argument("--out", type=Path)
    flags(parser)
    args = parser.parse_args(argv)
    if args.runs < 1 or args.pause < 0:
        parser.error("Use positive runs and a non-negative pause.")
    try:
        kb = KnowledgeBase(args.project)
        if not kb.documents():
            parser.error("No documents indexed. Upload the sample files first.")
        questions = json.loads(args.questions.read_text(encoding="utf-8"))
        if __name__ == "__main__":
            confirm(args, len(questions) * args.runs)
        report = evaluate(kb, get_llm(), questions, args.runs, args.pause)
        if args.out:
            args.out.parent.mkdir(parents=True, exist_ok=True)
            args.out.write_text(json.dumps(report, indent=2), encoding="utf-8")
    except (AgentError, OSError, ValueError) as exc:
        parser.error(str(exc))
    print("Model:", report["model"])
    for i, run in enumerate(report["runs"], 1):
        print(f"Run {i}: passed {run['passed']}/{report['total']}, "
              f"keyword citations {run['cited']}/{report['answerable']}")
    for key in ("passed", "cited"):
        print(f"{key}: min {report[key]['min']}, max {report[key]['max']}")


if __name__ == "__main__":
    main()
