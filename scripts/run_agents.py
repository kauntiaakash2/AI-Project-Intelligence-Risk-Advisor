"""Run the Milestone 2 agents on an indexed project.

  python -m scripts.run_agents --project demo                    # all agents
  python -m scripts.run_agents --project demo --agent risks
  python -m scripts.run_agents --project demo --out outputs/demo.json
Needs the selected provider key, and documents already ingested for the project.
"""
import argparse
import json
import sys
from pathlib import Path

from app.agents.llm import AgentError, get_llm
from app.agents.runner import run_agents
from app.rag.pipeline import KnowledgeBase


def summarize(result: dict) -> None:
    for agent, data in result.items():
        print(f"\n== {agent} ==")
        for key, items in data.items():
            if key == "not_found":
                for nf in items:
                    print(f"  not found: {nf}")
                continue
            if key == "coverage":
                if items:
                    print(f"  coverage: {items['chunks_used']} of {items['chunks_total']} chunks read"
                          + (" (PARTIAL)" if items["partial"] else ""))
                continue
            print(f"  {key}: {len(items)}")
            for it in items:
                label = it.get("description") or it.get("name") or it.get("task") or it.get("person")
                flag = "ok " if it.get("verified") else "?? "
                print(f"    {flag}{label}")
    print("\n(ok = evidence quote found in documents, ?? = quote NOT found, check manually)")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--project", required=True)
    ap.add_argument("--agent", default="all", choices=["all", "scope", "risks", "blockers"])
    ap.add_argument("--out")
    a = ap.parse_args()
    try:
        kb = KnowledgeBase(a.project)
        llm = get_llm()
        result = run_agents(kb, llm, which=a.agent)
    except (AgentError, ValueError) as exc:
        print(f"Error: {exc}")
        return 1
    print(f"Model: {llm.model}")
    summarize(result)
    if a.out:
        Path(a.out).parent.mkdir(parents=True, exist_ok=True)
        Path(a.out).write_text(json.dumps({"_model": llm.model, **result}, indent=2), encoding="utf-8")
        print(f"Saved {a.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
