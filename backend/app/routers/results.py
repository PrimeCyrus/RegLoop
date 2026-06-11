"""FR-2/3/4 results + FR-6 human review workflow."""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session, joinedload

from ..database import get_db
from ..models import Obligation, PullRequest, ReviewAction, Workspace
from ..schemas import ObligationOut, PullRequestOut, ReviewIn
from ..services.audit import log_event

router = APIRouter(prefix="/api", tags=["results"])

VALID_ACTIONS = {"approve": "approved", "reject": "rejected",
                 "modify": "modified", "escalate": "escalated"}


def _require_workspace(workspace_id: int, db: Session) -> Workspace:
    workspace = db.get(Workspace, workspace_id)
    if workspace is None:
        raise HTTPException(404, "Workspace not found")
    return workspace


@router.get("/workspaces/{workspace_id}/obligations", response_model=list[ObligationOut])
def list_obligations(workspace_id: int, db: Session = Depends(get_db)):
    _require_workspace(workspace_id, db)
    return (
        db.query(Obligation)
        .options(joinedload(Obligation.mappings), joinedload(Obligation.gap))
        .filter(Obligation.workspace_id == workspace_id)
        .order_by(Obligation.id)
        .all()
    )


@router.get("/workspaces/{workspace_id}/pull-requests", response_model=list[PullRequestOut])
def list_pull_requests(workspace_id: int, db: Session = Depends(get_db)):
    _require_workspace(workspace_id, db)
    return (
        db.query(PullRequest)
        .join(Obligation)
        .options(joinedload(PullRequest.review_actions))
        .filter(Obligation.workspace_id == workspace_id)
        .order_by(PullRequest.id)
        .all()
    )


@router.post("/pull-requests/{pr_id}/review", response_model=PullRequestOut)
def review_pull_request(pr_id: int, payload: ReviewIn, db: Session = Depends(get_db)):
    pr = db.get(PullRequest, pr_id)
    if pr is None:
        raise HTTPException(404, "Pull request not found")
    action = payload.action.strip().lower()
    if action not in VALID_ACTIONS:
        raise HTTPException(400, f"Invalid action '{payload.action}'. "
                                 f"Use one of: {', '.join(VALID_ACTIONS)}.")
    if action == "modify" and not payload.modified_amendment.strip():
        raise HTTPException(400, "Modify requires a 'modified_amendment' text.")

    review = ReviewAction(
        pull_request_id=pr.id,
        action=action,
        comment=payload.comment.strip(),
        modified_amendment=payload.modified_amendment.strip(),
        reviewer=payload.reviewer.strip() or "Compliance Analyst",
    )
    db.add(review)
    pr.status = VALID_ACTIONS[action]
    if action == "modify":
        pr.proposed_amendment = payload.modified_amendment.strip()
        pr.after_text = payload.modified_amendment.strip()
    db.commit()
    db.refresh(pr)

    workspace_id = pr.obligation.workspace_id
    log_event(
        db, workspace_id, f"pull_request_{pr.status}",
        detail=f"PR #{pr.id} {pr.status} by {review.reviewer}"
               + (f" — {review.comment}" if review.comment else ""),
        entity_type="pull_request", entity_id=pr.id, actor="human",
    )
    return pr
