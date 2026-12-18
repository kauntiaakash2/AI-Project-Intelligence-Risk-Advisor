"""FastAPI service. Run: uvicorn app.main:app --reload   (docs at /docs)"""
from __future__ import annotations

import secrets
import uuid
from pathlib import Path
from typing import Annotated, Literal, Optional

from fastapi import Depends, FastAPI, File, Header, HTTPException, Path as APIPath, Request, Response, UploadFile
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from app.config import SUPPORTED_EXTENSIONS, get_llm_status, get_settings, update_llm_config
from app.agents.llm import AgentError, LLMConfigError, get_llm
from app.agents.assistant import answer_question
from app.agents.documentation_agent import DocumentationAgent
from app.agents.health import score_project_health
from app.agents.runner import run_agents, plan_windows, AGENT_NAMES
from app.agents.schemas import DocumentationResult, ScopeResult
from app.insights import dashboard, save_analysis
from app.ingestion.parsers import IngestionError
from app.rag.pipeline import KnowledgeBase

app = FastAPI(title="AI Project Intelligence & Risk Advisor", version="0.1.0")
ProjectId = Annotated[str, APIPath(pattern=r"^[A-Za-z0-9_-]{1,50}$")]


class QueryRequest(BaseModel):
    query: str = Field(min_length=1)
    k: int = Field(default=5, ge=1, le=20)


class ChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=2000)


class AskRequest(BaseModel):
    question: str = Field(min_length=1, max_length=1000)
    history: list[ChatTurn] = Field(default_factory=list, max_length=6)


class AnalyzeRequest(BaseModel):
    scope: ScopeResult | None = None


class LLMSettingsUpdate(BaseModel):
    provider: Optional[str] = None
    api_key: Optional[str] = None
    model: Optional[str] = None


def _require_llm_settings_access(
    request: Request,
    x_admin_token: str | None = Header(default=None, alias="X-Admin-Token"),
) -> None:
    admin_token = get_settings().admin_token
    if admin_token:
        if x_admin_token is None or not secrets.compare_digest(x_admin_token, admin_token):
            raise HTTPException(401, "A valid X-Admin-Token header is required.")
        return

    client_host = request.client.host if request.client else ""
    if client_host not in {"127.0.0.1", "::1", "testclient"}:
        raise HTTPException(403, "LLM settings are available only to loopback clients unless ADMIN_TOKEN is set.")


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/settings/llm", dependencies=[Depends(_require_llm_settings_access)])
def llm_settings():
    """Return active LLM provider/model, masked API key status, and .env storage path."""
    return get_llm_status()


@app.put("/settings/llm", dependencies=[Depends(_require_llm_settings_access)])
def update_llm_settings(body: LLMSettingsUpdate):
    """Update LLM provider, API key, and/or model in .env and active environment."""
    try:
        return update_llm_config(provider=body.provider, api_key=body.api_key, model=body.model)
    except ValueError as exc:
        raise HTTPException(400, str(exc))


@app.post("/projects/{project_id}/documents")
async def upload_document(project_id: ProjectId, file: UploadFile = File(...),
                          batch: uuid.UUID | None = None):
    ext = Path(file.filename or "").suffix.lower()
    if ext not in SUPPORTED_EXTENSIONS:
        raise HTTPException(400, f"Unsupported file type '{ext}'. Allowed: {sorted(SUPPORTED_EXTENSIONS)}")

    upload_dir = Path(get_settings().upload_dir) / project_id
    upload_dir.mkdir(parents=True, exist_ok=True)
    saved = upload_dir / f"{uuid.uuid4().hex}{ext}"       # never trust client filenames on disk
    max_upload_mb = get_settings().max_upload_mb
    max_upload_bytes = max_upload_mb * 1024 * 1024
    total_bytes = 0
    too_large = False
    with saved.open("wb") as f:
        while chunk := file.file.read(1024 * 1024):
            total_bytes += len(chunk)
            if total_bytes > max_upload_bytes:
                too_large = True
                break
            f.write(chunk)

    if too_large:
        saved.unlink(missing_ok=True)
        raise HTTPException(413, f"File exceeds {max_upload_mb} MB upload limit.")

    try:
        result = KnowledgeBase(project_id).ingest_file(
            saved, original_name=file.filename, batch=str(batch) if batch else None)
    except IngestionError as exc:
        saved.unlink(missing_ok=True)
        raise HTTPException(422, str(exc))
    return result.to_dict()


@app.get("/projects/{project_id}/documents")
def list_documents(project_id: ProjectId):
    return KnowledgeBase(project_id).documents()


@app.get("/projects/{project_id}/index-status")
def index_status(project_id: ProjectId):
    return KnowledgeBase(project_id).index_status()


@app.post("/projects/{project_id}/reindex")
def reindex(project_id: ProjectId):
    kb = KnowledgeBase(project_id)
    try:
        count = kb.reindex()
    except (ValueError, IngestionError) as exc:
        raise HTTPException(409, str(exc)) from exc
    return {**kb.index_status(), "reindexed": count}


@app.delete("/projects/{project_id}/documents/{doc_id}")
def delete_document(project_id: ProjectId, doc_id: str):
    KnowledgeBase(project_id).remove_document(doc_id)
    return {"deleted": doc_id}


@app.post("/projects/{project_id}/query")
def query(project_id: ProjectId, body: QueryRequest):
    return {"query": body.query, "results": KnowledgeBase(project_id).retrieve(body.query, body.k)}


@app.get("/projects/{project_id}/dashboard")
def project_dashboard(project_id: ProjectId):
    return dashboard(KnowledgeBase(project_id))


class RunModel:
    """Count calls made by this request, excluding transport retries inside the SDK."""

    def __init__(self, response):
        self.client = get_llm()
        self.model = getattr(self.client, "model", "unrecorded")
        self.response = response
        self.calls = 0
        if response is not None:
            response.headers["X-Model-Calls"] = "0"

    def generate(self, system, prompt):
        self.calls += 1
        if self.response is not None:
            self.response.headers["X-Model-Calls"] = str(self.calls)
        return self.client.generate(system, prompt)


def _full_analysis(kb, llm, *, refresh=False, documents=None, windows=None, partial=False):
    if documents is None:
        documents = kb.documents()
    if refresh and not documents:
        raise HTTPException(400, "Upload documents before updating insights.")
    options = {"pause": get_settings().insights_agent_pause_seconds} if refresh else {}
    if windows or partial:
        options.update(windows=windows, partial=partial, pause=get_settings().insights_agent_pause_seconds)
    analysis = run_agents(kb, llm, **options)
    if documents and "_failures" not in analysis:
        save_analysis(kb.project_id, documents, analysis, llm)
    return analysis


@app.post("/projects/{project_id}/insights/refresh")
def refresh_insights(project_id: ProjectId):
    kb = KnowledgeBase(project_id)
    try:
        _full_analysis(kb, get_llm(), refresh=True)
        return dashboard(kb)
    except LLMConfigError as exc:
        raise HTTPException(503, str(exc))
    except AgentError as exc:
        raise HTTPException(502, str(exc))


@app.get("/projects/{project_id}/analysis-plan")
def analysis_plan(project_id: ProjectId):
    try:
        windows = plan_windows(KnowledgeBase(project_id))
    except AgentError as exc:
        raise HTTPException(409, str(exc))
    return {"windows": len(windows), "calls": len(windows) * len(AGENT_NAMES)}


@app.post("/projects/{project_id}/analyze")
def analyze(project_id: ProjectId, agent: str = "all", body: AnalyzeRequest | None = None,
            confirmed_calls: int | None = None, partial: bool = False, response: Response = None):
    """Run the Milestone 2 agents. agent = all | scope | risks | blockers"""
    try:
        kb = KnowledgeBase(project_id)
        if confirmed_calls is not None:
            documents = kb.documents()
            windows = plan_windows(kb)
            if agent != "all" or not windows or confirmed_calls != len(windows) * len(AGENT_NAMES):
                raise HTTPException(409, "Review and confirm the current analysis plan first.")
            return _full_analysis(kb, RunModel(response), windows=windows, documents=documents)
        llm = RunModel(response)
        if agent == "all":
            return _full_analysis(kb, llm, partial=partial)
        return run_agents(kb, llm, which=agent,
                          scope=body.scope if body else None)
    except LLMConfigError as exc:
        raise HTTPException(503, str(exc))
    except AgentError as exc:
        raise HTTPException(400 if "Unknown agent" in str(exc) else 502, str(exc))


@app.post("/projects/{project_id}/documentation")
def generate_documentation(project_id: ProjectId, response: Response = None):
    if response is not None:
        response.headers["X-Model-Calls"] = "0"
    kb = KnowledgeBase(project_id)
    if not kb.documents():
        return DocumentationResult(not_found=["No documents have been indexed for this project."])
    try:
        return DocumentationAgent(kb, RunModel(response)).run()
    except LLMConfigError as exc:
        raise HTTPException(503, str(exc))
    except AgentError as exc:
        raise HTTPException(502, str(exc))


@app.post("/projects/{project_id}/health-score")
def project_health_score(project_id: ProjectId, industry: str = "auto", refresh: bool = False,
                         response: Response = None):
    if response is not None:
        response.headers["X-Model-Calls"] = "0"
    kb = KnowledgeBase(project_id)
    if industry not in {"auto", "general", "software", "education", "healthcare", "finance", "commerce"}:
        raise HTTPException(400, f"Unknown industry '{industry}'.")
    documents = kb.documents()
    try:
        # Keep the document breakdown and the score tied to the same analysis.
        if refresh:
            if not documents:
                raise HTTPException(409, "Upload documents before running health analysis.")
            analysis = _full_analysis(kb, RunModel(response), refresh=True, documents=documents)
        else:
            snapshot = dashboard(kb)
            analysis = snapshot["analysis"]
            if not analysis or snapshot["stale"]:
                analysis = _full_analysis(kb, RunModel(response), documents=documents) if documents else {}
        return {**score_project_health(analysis, industry=industry),
                "documents": documents, "analysis": analysis}
    except LLMConfigError as exc:
        raise HTTPException(503, str(exc))
    except AgentError as exc:
        raise HTTPException(502, str(exc))


@app.post("/projects/{project_id}/ask")
def ask_project(project_id: ProjectId, body: AskRequest):
    kb = KnowledgeBase(project_id)
    if not kb.documents():
        return {"answer": "I couldn't find relevant uploaded documents for this question.",
                "citations": [], "grounded": False, "answer_confidence": "low"}
    try:
        return answer_question(kb, get_llm(), body.question,
                               [turn.model_dump() for turn in body.history])
    except LLMConfigError as exc:
        raise HTTPException(503, str(exc))
    except AgentError as exc:
        raise HTTPException(502, str(exc))


STATIC_DIR = Path(__file__).resolve().parent / "static"
if STATIC_DIR.exists():
    app.mount("/", StaticFiles(directory=str(STATIC_DIR), html=True), name="ui")
