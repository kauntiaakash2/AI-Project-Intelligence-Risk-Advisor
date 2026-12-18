from datetime import datetime
from uuid import uuid4

from fastapi.testclient import TestClient

from app import main
from app.rag.embedder import get_embedder
from app.models import Chunk

client = TestClient(main.app)
url = "/projects/northstar/documents"


def test_workspace_uses_northstar():
    portal = client.get("/portal.js").text
    chat = client.get("/assistant-widget.js").text
    for script in (portal, chat):
        assert 'const projectId = "northstar"' in script
        assert "advisor.projectId" not in script
    assert "projectIdInput" not in portal and "Load project" not in portal
    assert "Bring your documents together." in portal
    assert "Initial documents" in portal and "Incremental uploads" in portal


def test_workspace_document_rows_have_no_delete_control():
    portal = client.get("/portal.js").text
    rows = portal.split("async function loadDocuments()", 1)[1].split("function clearProjectResults", 1)[0]
    assert "doc-name" in rows and "upload-stamp" in rows
    assert "delete" not in rows.lower()


def test_initial_batch_addition_and_replacement(monkeypatch):
    monkeypatch.setattr(main, "get_llm", lambda: 1 / 0)
    batch = uuid4()

    def upload(filename, content, group=None):
        params = {"batch": str(group)} if group else {}
        res = client.post(url, files={"file": (filename, content)}, params=params)
        assert res.status_code == 200
        return res.json()["doc_id"]

    def files():
        return {d["filename"]: d for d in client.get(url).json()}

    upload("plan.txt", "A project proposal", batch)
    upload("tasks.txt", "Test the new checkout", batch)
    assert [d["upload_kind"] for d in files().values()] == ["initial", "initial"]
    note_id = upload("notes.txt", "Schedule new training", uuid4())
    note = files()["notes.txt"]
    assert note["upload_kind"] == "added"
    assert datetime.fromisoformat(note["uploaded_at"]).tzinfo
    upload("notes.txt", "Schedule new training")
    assert files()["notes.txt"] == note
    upload("plan.txt", "A revised proposal")
    assert files()["plan.txt"]["upload_kind"] == "updated"
    assert len(files()) == 3
    assert client.delete(f"{url}/{note_id}").status_code == 200
    assert set(files()) == {"plan.txt", "tasks.txt"}


def test_existing_documents_are_initial_without_invented_dates():
    kb = main.KnowledgeBase("northstar")
    chunk = Chunk("legacy_0000", "legacy", "original.txt", "txt", 0, "Existing plan")
    kb.store.add_chunks([chunk], get_embedder().embed([chunk.text]))
    client.post(url, files={"file": ("update.txt", b"New meeting notes")})
    original, update = client.get(url).json()
    assert original["upload_kind"] == "initial" and original["uploaded_at"] is None
    assert update["upload_kind"] == "added"
