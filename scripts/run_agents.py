"""Run the Milestone 2 agents on an indexed project.

  python -m scripts.run_agents --live --yes --project demo                    # all agents
  python -m scripts.run_agents --live --yes --project demo --agent risks
  python -m scripts.run_agents --live --yes --project demo --out outputs/demo.json
Needs the selected provider key, and documents already ingested for the project.
"""
import argparse
import json
import sys
from pathlib import Path

if not __package__:
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from scripts.live import confirm, flags

from app.agents.llm import AgentError, get_llm
from app.agents.runner import run_agents, plan_windows
from app.config import get_settings
from app.rag.pipeline import KnowledgeBase


def summarize(result: dict) -> None:
    for agent, data in result.items():
        print(f"\n== {agent} ==")
        for key, items in data.items():
            if not isinstance(items, list):
                continue
            if key == "not_found":
                for nf in items:
                    print(f"  not found: {nf}")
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
    ap.add_argument("--map-reduce", action="store_true", help="Analyze every window when enabled")
    flags(ap)
    a = ap.parse_args()
    try:
        kb = KnowledgeBase(a.project)
        windows = plan_windows(kb) if a.map_reduce else None
        if a.map_reduce and not windows:
            ap.error("Set AGENT_MAP_REDUCE=true and index documents first.")
        if __name__ == "__main__" or a.map_reduce:
            confirm(a, (3 if a.agent == "all" else 1) * (len(windows) if windows else 1))
        llm = get_llm()
        result = run_agents(kb, llm, which=a.agent, windows=windows, pause=get_settings().insights_agent_pause_seconds)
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
