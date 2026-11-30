"""FastAPI service. Run: uvicorn app.main:app --reload   (docs at /docs)"""
from __future__ import annotations

import shutil
import uuid
from pathlib import Path
from typing import Annotated

from fastapi import FastAPI, File, HTTPException, Path as APIPath, UploadFile
from pydantic import BaseModel, Field

from app.config import SUPPORTED_EXTENSIONS, get_settings
from app.ingestion.parsers import IngestionError
from app.rag.pipeline import KnowledgeBase

app = FastAPI(title="AI Project Intelligence & Risk Advisor", version="0.1.0")
ProjectId = Annotated[str, APIPath(pattern=r"^[A-Za-z0-9_-]{1,50}$")]


class QueryRequest(BaseModel):
    query: str = Field(min_length=1)
    k: int = Field(default=5, ge=1, le=20)


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/projects/{project_id}/documents")
async def upload_document(project_id: ProjectId, file: UploadFile = File(...)):
    ext = Path(file.filename or "").suffix.lower()
    if ext not in SUPPORTED_EXTENSIONS:
        raise HTTPException(400, f"Unsupported file type '{ext}'. Allowed: {sorted(SUPPORTED_EXTENSIONS)}")

    upload_dir = Path(get_settings().upload_dir) / project_id
    upload_dir.mkdir(parents=True, exist_ok=True)
    saved = upload_dir / f"{uuid.uuid4().hex}{ext}"       # never trust client filenames on disk
    with saved.open("wb") as f:
        shutil.copyfileobj(file.file, f)

    try:
        result = KnowledgeBase(project_id).ingest_file(saved, original_name=file.filename)
    except IngestionError as exc:
        saved.unlink(missing_ok=True)
        raise HTTPException(422, str(exc))
    return result.to_dict()


@app.get("/projects/{project_id}/documents")
def list_documents(project_id: ProjectId):
    return KnowledgeBase(project_id).documents()


@app.delete("/projects/{project_id}/documents/{doc_id}")
def delete_document(project_id: ProjectId, doc_id: str):
    KnowledgeBase(project_id).remove_document(doc_id)
    return {"deleted": doc_id}


@app.post("/projects/{project_id}/query")
def query(project_id: ProjectId, body: QueryRequest):
    return {"query": body.query, "results": KnowledgeBase(project_id).retrieve(body.query, body.k)}
