from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_upload_list_query_delete(samples):
    with open(samples / "meeting_notes.txt", "rb") as f:
        r = client.post("/projects/p1/documents", files={"file": ("meeting_notes.txt", f, "text/plain")})
    assert r.status_code == 200
    doc_id = r.json()["doc_id"]

    assert client.get("/projects/p1/documents").json()[0]["filename"] == "meeting_notes.txt"

    q = client.post("/projects/p1/query", json={"query": "pending decision database", "k": 2}).json()
    assert q["results"]

    assert client.delete(f"/projects/p1/documents/{doc_id}").status_code == 200
    assert client.get("/projects/p1/documents").json() == []


def test_bad_extension_400():
    r = client.post("/projects/p1/documents", files={"file": ("a.exe", b"xx", "application/octet-stream")})
    assert r.status_code == 400


def test_corrupt_pdf_422():
    r = client.post("/projects/p1/documents", files={"file": ("a.pdf", b"garbage", "application/pdf")})
    assert r.status_code == 422
