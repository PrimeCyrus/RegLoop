from sqlalchemy.orm import Session

from ..models import AuditEvent


def log_event(
    db: Session,
    workspace_id: int,
    event_type: str,
    detail: str = "",
    entity_type: str = "",
    entity_id: int | None = None,
    actor: str = "system",
) -> AuditEvent:
    event = AuditEvent(
        workspace_id=workspace_id,
        event_type=event_type,
        entity_type=entity_type,
        entity_id=entity_id,
        actor=actor,
        detail=detail,
    )
    db.add(event)
    db.commit()
    return event
