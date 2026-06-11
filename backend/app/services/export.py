"""Export the full compliance review package as JSON or a ZIP of CSVs."""
from __future__ import annotations

import csv
import io
import zipfile
from datetime import datetime, timezone

from sqlalchemy.orm import Session

from ..models import AuditEvent, Document, Obligation, PullRequest, Workspace

def _iso(dt) -> str:
    if not dt:
        return ""
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.isoformat().replace("+00:00", "Z")
def build_package(db: Session, workspace: Workspace) -> dict:
    obligations = (
        db.query(Obligation).filter(Obligation.workspace_id == workspace.id).all()
    )
    prs = (
        db.query(PullRequest)
        .join(Obligation)
        .filter(Obligation.workspace_id == workspace.id)
        .all()
    )
    events = (
        db.query(AuditEvent)
        .filter(AuditEvent.workspace_id == workspace.id)
        .order_by(AuditEvent.id)
        .all()
    )
    docs = db.query(Document).filter(Document.workspace_id == workspace.id).all()

    return {
        "export_generated_at": datetime.now(timezone.utc).isoformat(),
        "workspace": {
            "id": workspace.id,
            "name": workspace.name,
            "status": workspace.status,
            "ai_mode": workspace.llm_mode,
            "created_at": _iso(workspace.created_at),
            "analyzed_at": _iso(workspace.analyzed_at),
        },
        "documents": [
            {
                "id": d.id,
                "kind": d.kind,
                "filename": d.filename,
                "size_bytes": d.size_bytes,
                "uploaded_at": _iso(d.uploaded_at),
            }
            for d in docs
        ],
        "obligations": [
            {
                "id": o.id,
                "statement": o.statement,
                "citation": o.citation,
                "confidence": o.confidence,
                "domain": o.domain,
                "policy_mappings": [
                    {
                        "policy_name": m.policy_name,
                        "section": m.section,
                        "excerpt": m.excerpt,
                        "confidence": m.confidence,
                    }
                    for m in o.mappings
                ],
                "gap_analysis": {
                    "coverage_status": o.gap.coverage_status,
                    "reasoning": o.gap.reasoning,
                    "risk": o.gap.risk,
                    "citation": o.gap.citation,
                }
                if o.gap
                else None,
            }
            for o in obligations
        ],
        "pull_requests": [
            {
                "id": pr.id,
                "obligation_id": pr.obligation_id,
                "target_policy": pr.target_policy_name,
                "title": pr.title,
                "gap_description": pr.gap_description,
                "proposed_amendment": pr.proposed_amendment,
                "before_text": pr.before_text,
                "after_text": pr.after_text,
                "regulatory_citation": pr.regulatory_citation,
                "suggested_owner": pr.suggested_owner,
                "risk": pr.risk,
                "confidence": pr.confidence,
                "status": pr.status,
                "review_actions": [
                    {
                        "action": a.action,
                        "comment": a.comment,
                        "modified_amendment": a.modified_amendment,
                        "reviewer": a.reviewer,
                        "timestamp": _iso(a.created_at),
                    }
                    for a in pr.review_actions
                ],
            }
            for pr in prs
        ],
        "audit_trail": [
            {
                "id": e.id,
                "event_type": e.event_type,
                "entity_type": e.entity_type,
                "entity_id": e.entity_id,
                "actor": e.actor,
                "detail": e.detail,
                "timestamp": _iso(e.created_at),
            }
            for e in events
        ],
    }


def _csv_bytes(header: list[str], rows: list[list]) -> str:
    buf = io.StringIO()
    writer = csv.writer(buf, lineterminator="\n")
    writer.writerow(header)
    writer.writerows(rows)
    return buf.getvalue()


def build_csv_zip(package: dict) -> bytes:
    """Render the JSON package as a ZIP containing one CSV per artifact type."""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr(
            "obligations.csv",
            _csv_bytes(
                ["id", "statement", "citation", "confidence", "domain"],
                [
                    [o["id"], o["statement"], o["citation"], o["confidence"], o["domain"]]
                    for o in package["obligations"]
                ],
            ),
        )
        zf.writestr(
            "policy_mappings.csv",
            _csv_bytes(
                ["obligation_id", "policy_name", "section", "excerpt", "confidence"],
                [
                    [o["id"], m["policy_name"], m["section"], m["excerpt"], m["confidence"]]
                    for o in package["obligations"]
                    for m in o["policy_mappings"]
                ],
            ),
        )
        zf.writestr(
            "gap_analysis.csv",
            _csv_bytes(
                ["obligation_id", "coverage_status", "risk", "reasoning", "citation"],
                [
                    [
                        o["id"],
                        o["gap_analysis"]["coverage_status"],
                        o["gap_analysis"]["risk"],
                        o["gap_analysis"]["reasoning"],
                        o["gap_analysis"]["citation"],
                    ]
                    for o in package["obligations"]
                    if o["gap_analysis"]
                ],
            ),
        )
        zf.writestr(
            "pull_requests.csv",
            _csv_bytes(
                [
                    "id", "obligation_id", "title", "target_policy", "gap_description",
                    "proposed_amendment", "before_text", "after_text",
                    "regulatory_citation", "suggested_owner", "risk", "confidence", "status",
                ],
                [
                    [
                        pr["id"], pr["obligation_id"], pr["title"], pr["target_policy"],
                        pr["gap_description"], pr["proposed_amendment"], pr["before_text"],
                        pr["after_text"], pr["regulatory_citation"], pr["suggested_owner"],
                        pr["risk"], pr["confidence"], pr["status"],
                    ]
                    for pr in package["pull_requests"]
                ],
            ),
        )
        zf.writestr(
            "review_decisions.csv",
            _csv_bytes(
                ["pull_request_id", "action", "reviewer", "comment", "modified_amendment", "timestamp"],
                [
                    [pr["id"], a["action"], a["reviewer"], a["comment"], a["modified_amendment"], a["timestamp"]]
                    for pr in package["pull_requests"]
                    for a in pr["review_actions"]
                ],
            ),
        )
        zf.writestr(
            "audit_trail.csv",
            _csv_bytes(
                ["id", "timestamp", "event_type", "entity_type", "entity_id", "actor", "detail"],
                [
                    [e["id"], e["timestamp"], e["event_type"], e["entity_type"], e["entity_id"], e["actor"], e["detail"]]
                    for e in package["audit_trail"]
                ],
            ),
        )
    return buf.getvalue()
