"""FastAPI service. Run: uvicorn app.main:app --reload   (docs at /docs)"""
from __future__ import annotations

import shutil
import uuid
from pathlib import Path
from typing import Annotated, Optional

from fastapi import FastAPI, File, HTTPException, Path as APIPath, UploadFile
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from app.config import SUPPORTED_EXTENSIONS, get_llm_status, get_settings, update_llm_config
from app.agents.llm import AgentError, LLMConfigError, get_llm
from app.agents.runner import run_agents
from app.ingestion.parsers import IngestionError
from app.rag.pipeline import KnowledgeBase

app = FastAPI(title="AI Project Intelligence & Risk Advisor", version="0.1.0")
ProjectId = Annotated[str, APIPath(pattern=r"^[A-Za-z0-9_-]{1,50}$")]


class QueryRequest(BaseModel):
    query: str = Field(min_length=1)
    k: int = Field(default=5, ge=1, le=20)


class LLMSettingsUpdate(BaseModel):
    provider: Optional[str] = None
    api_key: Optional[str] = None
    model: Optional[str] = None


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/settings/llm")
def llm_settings():
    """Return active LLM provider/model, masked API key status, and .env storage path."""
    return get_llm_status()


@app.put("/settings/llm")
def update_llm_settings(body: LLMSettingsUpdate):
    """Update LLM provider, API key, and/or model in .env and active environment."""
    try:
        return update_llm_config(provider=body.provider, api_key=body.api_key, model=body.model)
    except ValueError as exc:
        raise HTTPException(400, str(exc))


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


@app.post("/projects/{project_id}/analyze")
def analyze(project_id: ProjectId, agent: str = "all"):
    """Run the Milestone 2 agents. agent = all | scope | risks | blockers"""
    try:
        llm = get_llm()
        return run_agents(KnowledgeBase(project_id), llm, which=agent)
    except LLMConfigError as exc:
        raise HTTPException(503, str(exc))
    except AgentError as exc:
        raise HTTPException(400 if "Unknown agent" in str(exc) else 502, str(exc))


STATIC_DIR = Path(__file__).resolve().parent / "static"
if STATIC_DIR.exists():
    app.mount("/", StaticFiles(directory=str(STATIC_DIR), html=True), name="ui")
