from datetime import datetime

from pydantic import BaseModel, ConfigDict


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class DocumentOut(ORMModel):
    id: int
    kind: str
    filename: str
    size_bytes: int
    page_count: int
    uploaded_at: datetime


class WorkspaceOut(ORMModel):
    id: int
    name: str
    status: str
    status_detail: str
    llm_mode: str
    created_at: datetime
    analyzed_at: datetime | None
    documents: list[DocumentOut] = []


class PolicyMappingOut(ORMModel):
    id: int
    document_id: int | None
    policy_name: str
    section: str
    excerpt: str
    confidence: float


class GapOut(ORMModel):
    id: int
    coverage_status: str
    reasoning: str
    risk: str
    citation: str


class ObligationOut(ORMModel):
    id: int
    statement: str
    citation: str
    confidence: float
    domain: str
    mappings: list[PolicyMappingOut] = []
    gap: GapOut | None = None


class ReviewActionOut(ORMModel):
    id: int
    action: str
    comment: str
    modified_amendment: str
    reviewer: str
    created_at: datetime


class PullRequestOut(ORMModel):
    id: int
    obligation_id: int
    target_document_id: int | None
    target_policy_name: str
    title: str
    gap_description: str
    proposed_amendment: str
    before_text: str
    after_text: str
    regulatory_citation: str
    suggested_owner: str
    risk: str
    confidence: float
    status: str
    created_at: datetime
    review_actions: list[ReviewActionOut] = []


class ReviewIn(BaseModel):
    action: str  # approve | reject | modify | escalate
    comment: str = ""
    modified_amendment: str = ""
    reviewer: str = "Compliance Analyst"


class AuditEventOut(ORMModel):
    id: int
    event_type: str
    entity_type: str
    entity_id: int | None
    actor: str
    detail: str
    created_at: datetime


class TraceRowOut(BaseModel):
    obligation_id: int
    regulatory_source: str
    obligation: str
    citation: str
    policy_mapping: str
    coverage_status: str
    risk: str
    proposed_amendment: str
    review_decision: str
    responsible_owner: str
    last_updated: datetime | None


class WorkspaceCreate(BaseModel):
    name: str = "Compliance Review"


class AnalyzeIn(BaseModel):
    model: str | None = None

