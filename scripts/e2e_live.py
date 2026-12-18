"""Exercise the API in-process with live credentials. Use an empty test project."""
import argparse
from datetime import datetime, timezone
import time
import sys
from pathlib import Path

if not __package__:
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from scripts.live import confirm, flags

from fastapi.testclient import TestClient

from app.config import get_settings
from app.main import app
from app.rag.vector_store import _collection_name

NOTE = "Action items: Meera to publish the accessibility checklist by Friday."
FILES = ("proposal.pdf", "srs.docx", "tasks.csv", "meeting_notes.txt")


def evidence(sections):
    return [item for section in sections for items in section.values()
            for item in items if isinstance(item, dict) and "verified" in item]


def run(client, project, samples, pause, model, report):
    base = f"/projects/{project}"
    rows = ["| UTC | Project | Model | Step | Result | Observations |", "|---|---|---|---|---|---|"]
    step = "Check empty project"
    called = False

    def record(message, status="PASS"):
        values = [datetime.now(timezone.utc).isoformat(), project, model, step, status, message]
        rows.append("| " + " | ".join(str(v).replace("|", "\\|").replace("\n", " ") for v in values) + " |")

    def request(method, path, *, live=False, **kwargs):
        nonlocal called
        if live and called and pause:
            time.sleep(pause)
        response = client.request(method, base + path, **kwargs)
        if live:
            called = True
        if not response.is_success:
            raise RuntimeError(f"HTTP {response.status_code} {response.json()['detail']}")
        return response.json()

    def check(ok, message):
        if not ok:
            raise RuntimeError(message)

    def check_items(items):
        count = sum(item["verified"] for item in items)
        detail = f"Verified {count}/{len(items)}"
        check(count and count == len(items), detail)
        return detail

    def search():
        hits = request("POST", "/query", json={"query": NOTE, "k": 20})["results"]
        return [h for h in hits if h["metadata"]["filename"] == "additional_notes.txt"]

    try:
        _collection_name(project)
        check(not request("GET", "/documents"), "Choose an empty project to protect existing documents.")
        record("Empty index")
        for name in FILES:
            step = f"Upload {name}"
            doc = request("POST", "/documents", files={"file": (name, (samples / name).read_bytes())})
            check(doc["chunks_indexed"], "No chunks indexed")
            record(f"{doc['chunks_indexed']} chunks")

        step = "Analyze"
        analysis = request("POST", "/analyze", live=True)
        stats = check_items(evidence(analysis.values()))
        check(all(evidence([analysis[key]]) for key in ("scope", "risks", "blockers")), "Missing agent findings")
        sections = [evidence([analysis[key]]) for key in ("scope", "risks", "blockers")]
        covered = sum(any(item["verified"] for item in section) for section in sections)
        record(f"{stats} findings. Verified {covered}/{len(sections)} agents with evidence.")
        step = "Generate documentation"
        drafts = request("POST", "/documentation", live=True)
        stats = check_items(evidence([drafts]))
        check(all(drafts[key] for key in ("user_stories", "risk_register", "action_items")), "Missing draft section")
        record(stats)
        step = "Score health"
        health = request("POST", "/health-score", live=True)
        check(health["score"] is not None, health["method"])
        record(f"Score {health['score']}")
        for question, keyword in [("Who leads the backend?", "riya"),
                                  ("What is blocking the registration form?", "api contract"),
                                  ("What is the project budget?", None)]:
            step = question
            reply = request("POST", "/ask", live=True, json={"question": question})
            if keyword:
                check(reply["grounded"] and keyword in reply["answer"].casefold(),
                      f"Expected grounded answer containing {keyword}")
            else:
                check(not reply["grounded"], "Expected refusal")
            record(f"Grounded {reply['grounded']}, verified citations {len(reply['citations'])}")

        step = "Add meeting notes"
        doc = request("POST", "/documents", files={"file": ("additional_notes.txt", NOTE.encode())})
        dashboard = request("GET", "/dashboard")
        check(dashboard["stale"] and doc["filename"] in dashboard["changes"]["added"], "Missing stale flag or addition")
        check(any(NOTE in h["text"] for h in search()), "New note missing from search")
        record(f"{dashboard['document_count']} documents, stale, new text searchable")
        step = "Refresh after upload"
        updated = request("POST", "/insights/refresh", live=True)
        stats = check_items(evidence(updated["analysis"].values()))
        actions = updated["analysis"]["blockers"]["action_items"]
        check(not updated["stale"] and any(i["source"] == doc["filename"] and
              "checklist" in i["task"].lower() for i in actions), "New verified action missing")
        record(stats + ", checklist action present")
        step = "Delete meeting notes"
        request("DELETE", "/documents/" + doc["doc_id"])
        check(not search() and request("GET", "/dashboard")["stale"], "Deletion missing from search or dashboard")
        record("Stale, no hits from deleted notes")
        step = "Refresh after deletion"
        updated = request("POST", "/insights/refresh", live=True)
        items = evidence(updated["analysis"].values())
        stats = check_items(items)
        check(not updated["stale"] and all(i["source"] != doc["filename"] and
              "checklist" not in str(i).lower() for i in items), "Deleted evidence still present")
        record(stats + ", deleted action absent")
    except Exception as exc:
        record(str(exc), "FAIL")
        return 1
    finally:
        table = "\n".join(rows) + "\n"
        print(table)
        report.parent.mkdir(parents=True, exist_ok=True)
        report.write_text(table, encoding="utf-8")
    return 0


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--project", required=True)
    parser.add_argument("--pause", type=float, default=20, help="Seconds between model-using endpoints")
    flags(parser)
    args = parser.parse_args(argv)
    if args.pause < 0:
        parser.error("Pause must be non-negative")
    confirm(args, 13)
    settings = get_settings()
    provider = settings.llm_provider.strip().lower()
    model = getattr(settings, provider + "_model", "unknown") if provider in ("groq", "gemini") else "unknown"
    with TestClient(app) as client:
        return run(client, args.project, Path("sample_docs"), args.pause, model, Path("outputs/e2e_report.md"))


if __name__ == "__main__":
    raise SystemExit(main())
