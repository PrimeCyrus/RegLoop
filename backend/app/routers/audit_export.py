"""FR-7 Audit Memory + FR-8 Export."""
import json

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from sqlalchemy.orm import Session, joinedload

from ..database import get_db
from ..models import AuditEvent, Document, Obligation, Workspace
from ..schemas import AuditEventOut, TraceRowOut
from ..services.audit import log_event
from ..services.export import build_csv_zip, build_package

router = APIRouter(prefix="/api/workspaces/{workspace_id}", tags=["audit", "export"])


def _require_workspace(workspace_id: int, db: Session) -> Workspace:
    workspace = db.get(Workspace, workspace_id)
    if workspace is None:
        raise HTTPException(404, "Workspace not found")
    return workspace


@router.get("/audit", response_model=list[AuditEventOut])
def audit_trail(workspace_id: int, db: Session = Depends(get_db)):
    _require_workspace(workspace_id, db)
    return (
        db.query(AuditEvent)
        .filter(AuditEvent.workspace_id == workspace_id)
        .order_by(AuditEvent.id)
        .all()
    )


@router.get("/trace", response_model=list[TraceRowOut])
def traceability(workspace_id: int, db: Session = Depends(get_db)):
    """End-to-end traceability: regulation → obligation → mapping → gap → PR → decision."""
    _require_workspace(workspace_id, db)
    regulation = (
        db.query(Document)
        .filter(Document.workspace_id == workspace_id, Document.kind == "regulation")
        .first()
    )
    obligations = (
        db.query(Obligation)
        .options(
            joinedload(Obligation.mappings),
            joinedload(Obligation.gap),
            joinedload(Obligation.pull_request),
        )
        .filter(Obligation.workspace_id == workspace_id)
        .order_by(Obligation.id)
        .all()
    )
    rows = []
    for ob in obligations:
        pr = ob.pull_request
        decision = "—"
        owner = pr.suggested_owner if pr else ""
        last_updated = None
        if pr:
            decision = pr.status
            last_updated = pr.created_at
            if pr.review_actions:
                last = pr.review_actions[-1]
                decision = f"{pr.status} by {last.reviewer}"
                last_updated = last.created_at
        elif ob.gap and ob.gap.coverage_status == "fully_covered":
            decision = "no action required"
        rows.append(
            TraceRowOut(
                obligation_id=ob.id,
                regulatory_source=regulation.filename if regulation else "",
                obligation=ob.statement,
                citation=ob.citation,
                policy_mapping="; ".join(
                    f"{m.policy_name} [{m.section}]" for m in ob.mappings
                ) or "No mapping found",
                coverage_status=ob.gap.coverage_status if ob.gap else "",
                risk=ob.gap.risk if ob.gap else "",
                proposed_amendment=pr.proposed_amendment if pr else "",
                review_decision=decision,
                responsible_owner=owner,
                last_updated=last_updated,
            )
        )
    return rows


@router.get("/export/json")
def export_json(workspace_id: int, db: Session = Depends(get_db)):
    workspace = _require_workspace(workspace_id, db)
    package = build_package(db, workspace)
    log_event(db, workspace_id, "export_generated", detail="format: JSON", actor="human")
    return Response(
        content=json.dumps(package, indent=2),
        media_type="application/json",
        headers={
            "Content-Disposition": f"attachment; filename=regloop_review_ws{workspace_id}.json"
        },
    )


@router.get("/export/csv")
def export_csv(workspace_id: int, db: Session = Depends(get_db)):
    workspace = _require_workspace(workspace_id, db)
    package = build_package(db, workspace)
    payload = build_csv_zip(package)
    log_event(db, workspace_id, "export_generated", detail="format: CSV (zip)", actor="human")
    return Response(
        content=payload,
        media_type="application/zip",
        headers={
            "Content-Disposition": f"attachment; filename=regloop_review_ws{workspace_id}_csv.zip"
        },
    )
