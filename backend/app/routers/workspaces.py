"""FR-1 Upload Workspace + analysis kickoff."""
import shutil
import uuid
from pathlib import Path

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy.orm import Session

from .. import config
from ..database import get_db
from ..models import Document, Workspace
from ..schemas import DocumentOut, WorkspaceCreate, WorkspaceOut, AnalyzeIn
from ..services.audit import log_event
from ..services.documents import validate_matrix_csv, validate_pdf
from ..services.pipeline import run_analysis

router = APIRouter(prefix="/api/workspaces", tags=["workspaces"])

KIND_RULES = {
    "regulation": {"max": 1, "ext": ".pdf", "label": "regulatory update document"},
    "policy": {"max": 3, "ext": ".pdf", "label": "internal policy document"},
    "matrix": {"max": 1, "ext": ".csv", "label": "responsibility matrix"},
}


@router.post("", response_model=WorkspaceOut)
def create_workspace(payload: WorkspaceCreate, db: Session = Depends(get_db)):
    workspace = Workspace(name=payload.name or "Compliance Review")
    db.add(workspace)
    db.commit()
    db.refresh(workspace)
    log_event(db, workspace.id, "workspace_created", detail=workspace.name, actor="human")
    return workspace


@router.get("", response_model=list[WorkspaceOut])
def list_workspaces(db: Session = Depends(get_db)):
    return db.query(Workspace).order_by(Workspace.id.desc()).all()


@router.get("/{workspace_id}", response_model=WorkspaceOut)
def get_workspace(workspace_id: int, db: Session = Depends(get_db)):
    workspace = db.get(Workspace, workspace_id)
    if workspace is None:
        raise HTTPException(404, "Workspace not found")
    return workspace


@router.patch("/{workspace_id}", response_model=WorkspaceOut)
def rename_workspace(workspace_id: int, payload: WorkspaceCreate, db: Session = Depends(get_db)):
    workspace = db.get(Workspace, workspace_id)
    if workspace is None:
        raise HTTPException(404, "Workspace not found")
    new_name = (payload.name or "").strip()
    if not new_name:
        raise HTTPException(400, "Workspace name cannot be empty.")
    old_name = workspace.name
    workspace.name = new_name[:255]
    db.commit()
    db.refresh(workspace)
    if old_name != workspace.name:
        log_event(
            db, workspace_id, "workspace_renamed",
            detail=f"'{old_name}' renamed to '{workspace.name}'", actor="human",
        )
    return workspace


@router.delete("/{workspace_id}")
def delete_workspace(workspace_id: int, db: Session = Depends(get_db)):
    workspace = db.get(Workspace, workspace_id)
    if workspace is None:
        raise HTTPException(404, "Workspace not found")
    if workspace.status in ("extracting", "mapping", "generating_prs"):
        raise HTTPException(409, "Cannot delete a workspace while analysis is running.")
    # Remove uploaded files from disk, then cascade-delete all DB records
    # (documents, obligations, mappings, gaps, PRs, reviews, audit events).
    shutil.rmtree(config.UPLOAD_DIR / f"ws_{workspace_id}", ignore_errors=True)
    db.delete(workspace)
    db.commit()
    return {"ok": True}


def _get_editable_workspace(workspace_id: int, db: Session) -> Workspace:
    workspace = db.get(Workspace, workspace_id)
    if workspace is None:
        raise HTTPException(404, "Workspace not found")
    if workspace.status not in ("draft", "failed"):
        raise HTTPException(409, f"Workspace is '{workspace.status}' — uploads are locked.")
    return workspace


@router.post("/{workspace_id}/documents", response_model=DocumentOut)
async def upload_document(
    workspace_id: int,
    kind: str = Form(...),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    workspace = _get_editable_workspace(workspace_id, db)
    rules = KIND_RULES.get(kind)
    if rules is None:
        raise HTTPException(400, f"Unknown document kind '{kind}'. Use regulation|policy|matrix.")

    filename = file.filename or "upload"
    if not filename.lower().endswith(rules["ext"]):
        raise HTTPException(400, f"A {rules['label']} must be a {rules['ext'].upper()} file.")

    existing = [d for d in workspace.documents if d.kind == kind]
    if len(existing) >= rules["max"]:
        raise HTTPException(
            400,
            f"At most {rules['max']} {rules['label']}(s) allowed. Remove one first to replace it.",
        )

    raw = await file.read()
    if len(raw) == 0:
        raise HTTPException(400, "Uploaded file is empty.")
    if len(raw) > config.MAX_UPLOAD_BYTES:
        raise HTTPException(400, "File exceeds the 20 MB upload limit.")
    if rules["ext"] == ".pdf" and not validate_pdf(raw):
        raise HTTPException(400, f"'{filename}' is not a valid PDF file.")
    if rules["ext"] == ".csv":
        ok, reason = validate_matrix_csv(raw)
        if not ok:
            raise HTTPException(400, reason)

    workspace_dir = config.UPLOAD_DIR / f"ws_{workspace_id}"
    workspace_dir.mkdir(parents=True, exist_ok=True)
    stored = workspace_dir / f"{uuid.uuid4().hex}_{Path(filename).name}"
    stored.write_bytes(raw)

    page_count = 0
    if rules["ext"] == ".pdf":
        try:
            from pypdf import PdfReader

            page_count = len(PdfReader(str(stored)).pages)
        except Exception:
            stored.unlink(missing_ok=True)
            raise HTTPException(400, f"'{filename}' could not be read as a PDF.")

    doc = Document(
        workspace_id=workspace_id,
        kind=kind,
        filename=filename,
        stored_path=str(stored),
        size_bytes=len(raw),
        page_count=page_count,
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)
    log_event(
        db, workspace_id, "document_uploaded",
        detail=f"{rules['label']}: {filename} ({len(raw)} bytes)",
        entity_type="document", entity_id=doc.id, actor="human",
    )
    return doc


@router.delete("/{workspace_id}/documents/{document_id}")
def delete_document(workspace_id: int, document_id: int, db: Session = Depends(get_db)):
    _get_editable_workspace(workspace_id, db)
    doc = db.get(Document, document_id)
    if doc is None or doc.workspace_id != workspace_id:
        raise HTTPException(404, "Document not found")
    Path(doc.stored_path).unlink(missing_ok=True)
    log_event(
        db, workspace_id, "document_removed",
        detail=f"{doc.kind}: {doc.filename}",
        entity_type="document", entity_id=doc.id, actor="human",
    )
    db.delete(doc)
    db.commit()
    return {"ok": True}


@router.post("/{workspace_id}/analyze", response_model=WorkspaceOut)
def start_analysis(
    workspace_id: int,
    background_tasks: BackgroundTasks,
    payload: AnalyzeIn = None,
    db: Session = Depends(get_db),
):
    workspace = db.get(Workspace, workspace_id)
    if workspace is None:
        raise HTTPException(404, "Workspace not found")
    if workspace.status not in ("draft", "failed"):
        raise HTTPException(409, f"Analysis already {workspace.status}.")

    kinds = {}
    for doc in workspace.documents:
        kinds.setdefault(doc.kind, []).append(doc)
    missing = []
    if not kinds.get("regulation"):
        missing.append("1 regulatory update PDF")
    if not kinds.get("policy"):
        missing.append("1–3 internal policy PDFs")
    if not kinds.get("matrix"):
        missing.append("1 responsibility matrix CSV")
    if missing:
        raise HTTPException(400, "Cannot start analysis. Missing: " + "; ".join(missing))

    # Re-running after a failure: clear previous partial results.
    for ob in list(workspace.obligations):
        db.delete(ob)
    workspace.status = "extracting"
    workspace.status_detail = "Queued for analysis…"
    db.commit()

    model_name = payload.model if payload else None
    background_tasks.add_task(run_analysis, workspace_id, model_name)
    db.refresh(workspace)
    return workspace
