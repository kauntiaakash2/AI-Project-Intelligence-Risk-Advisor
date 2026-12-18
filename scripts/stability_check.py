"""Measure uncached agreement of verified findings across analysis runs."""
import time
from itertools import combinations

if __package__ in (None, ""):
    import sys
    from pathlib import Path
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.agents.evidence import norm, title


def compare(runs):
    report = {}
    for agent, sections in runs[0].items():
        for key in sections:
            if key == "not_found":
                continue
            groups = [{norm(title(i)) for i in run[agent][key] if i["verified"]} for run in runs]
            report[f"{agent}.{key}"] = {
                "pairwise_jaccard": [len(a & b)/len(a | b) if a | b else None
                                     for a, b in combinations(groups, 2)],
                "always_present": sorted(set.intersection(*groups))}
    return report


def stability(kb, chunks, facts, args):
    from scripts.diagnose_quality import check_live, extract, Script, AGENTS
    live = check_live(args, args.runs * len(AGENTS))
    runs = []
    for index in range(args.runs):
        if live and index:
            time.sleep(args.pause)
        model = live or Script(facts, noise=index)
        result, _, _ = extract(kb, chunks, facts, model, pause=args.pause if live else 0)
        runs.append(result)
    return dict(model=model.model, runs=len(runs), sections=compare(runs))


if __name__ == "__main__":
    from scripts.eval_retrieval import parser_for, run
    parser = parser_for(__doc__, live=True)
    parser.add_argument("--runs", type=int, default=3)
    args = parser.parse_args()
    if args.runs < 2 or args.pause < 0:
        parser.error("Provide at least two runs and a non-negative pause.")
    run(args, stability)
