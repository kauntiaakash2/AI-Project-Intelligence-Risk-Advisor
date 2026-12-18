"""Separate source selection misses from extraction and validation errors."""
import json
import sys
import time
from collections import Counter
from pathlib import Path
from unittest.mock import patch

if not __package__:
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from scripts.eval_retrieval import AGENTS, SECTIONS, contains, estimate, parser_for, run
from app.agents.base import _norm
from app.agents.evidence import consolidate
from app.agents.llm import get_llm


def check_live(args, calls):
    if args.live:
        print(f"Planned LLM calls: {calls} (validation and provider retries may add attempts)", flush=True)
        if not args.yes:
            raise SystemExit("Confirm with --live --yes before sending document excerpts.")
        return get_llm()


class Script:
    model = "scripted quote echo"

    def __init__(self, facts, noise=None):
        self.facts = facts
        self.noise = noise
        self.calls = []

    def generate(self, system, prompt):
        self.calls.append(system + " " + prompt)
        result = {}
        for f in self.facts:
            section = f["section"]
            if section not in SECTIONS[self.agent] or not contains(f, self.hits):
                continue
            title = {"action_items": "task", "milestones": "name", "deliverables": "name",
                     "responsibilities": "role_or_task"}.get(section, "description")
            item = {k: v for k, v in f.items() if k != "section"}
            item[title] = f["evidence"]
            if title == "role_or_task":
                item.setdefault("person", f["evidence"].split()[0])
            result.setdefault(section, []).append(item)
        if self.noise is not None:
            for rows in result.values():
                if len(rows) > 1:
                    rows.pop(self.noise % len(rows))
        return json.dumps(result)


def matches(f, row):
    a, b = _norm(f["evidence"]), _norm(row["evidence"])
    return f["source"] == row["source"] and (a in b or (len(b) >= 12 and b in a))


def classify(f, hits, rows):
    if not contains(f, hits):
        return "RETRIEVAL MISS"
    matched = [(s, r) for s, r in rows if matches(f, r)]
    same = [r for s, r in matched if s == f["section"]]
    if not same:
        return "WRONG SECTION" if matched else "EXTRACTION MISS"
    verified = [r for r in same if r["verified"]]
    if not verified:
        return "VERIFICATION MISS"
    for row in verified:
        if not row.get("field_unverified") and all(
            row.get(k) == f[k] for k in ("owner", "due_date", "person") if k in f
        ):
            return "PASS"
    return "FIELD ERROR"


def extract(kb, chunks, facts, model, oracle=False, pause=0):
    runs, selected, sizes = {}, {}, {}
    scope = None
    for cls in AGENTS:
        if runs and pause:
            time.sleep(pause)
        agent = cls(kb, model, **({"scope": scope} if cls.name == "risks" else {}))
        if oracle:
            relevant = [f for f in facts if f["section"] in SECTIONS[cls.name]]
            hits = [c for c in chunks if any(contains(f, [c]) for f in relevant)]
            if sum(len(c["text"].split()) for c in hits) > 4000:
                raise ValueError("Oracle too large for a single request. Use a smaller truth subset.")
        else:
            hits = agent.gather_context()
        selected[cls.name] = hits
        if isinstance(model, Script):
            model.agent, model.hits = cls.name, hits
        with patch.object(agent, "gather_context", return_value=hits):
            result = agent.run()
        if cls.name == "scope":
            scope = result
        runs[cls.name] = result.model_dump()
        if hits and isinstance(model, Script):
            sizes[cls.name] = estimate(model.calls[-1])
    return consolidate(runs), selected, sizes


def diagnose(kb, chunks, facts, args):
    model = check_live(args, len(AGENTS)) or Script(facts)
    runs, selected, sizes = extract(kb, chunks, facts, model, args.oracle, args.pause if args.live else 0)
    rows = [(s, row) for name, sections in runs.items() for s in SECTIONS[name] for row in sections[s]]
    details = []
    for f in facts:
        agent = next(a for a in SECTIONS if f["section"] in SECTIONS[a])
        details.append(dict(**f, agent=agent, result=classify(f, selected[agent], rows)))
    counts = Counter(d["result"] for d in details)
    correct = sum(r["verified"] and any(s == f["section"] and matches(f, r) for f in facts)
                  for s, r in rows)
    return dict(model=model.model, oracle=args.oracle, details=details, counts=counts,
                recall=counts["PASS"]/len(facts), precision=correct/len(rows) if rows else None,
                verified=sum(r["verified"] for _, r in rows)/len(rows) if rows else None, tokens=sizes)


if __name__ == "__main__":
    parser = parser_for(__doc__, live=True)
    parser.add_argument("--oracle", action="store_true")
    run(parser.parse_args(), diagnose)
