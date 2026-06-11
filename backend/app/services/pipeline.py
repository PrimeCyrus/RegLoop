"""Analysis pipeline orchestration.

Runs as a FastAPI background task:
  Stage 1: obligation extraction from the regulation PDF
  Stage 2: policy mapping + gap analysis against uploaded policies
  Stage 3: policy pull request generation for every non-fully-covered obligation

Every stage persists its results and writes audit events so the trail is
complete even if a later stage fails.
"""
from __future__ import annotations

import logging
import traceback

from ..database import SessionLocal
from ..models import (
    Document,
    GapAnalysis,
    Obligation,
    PolicyMapping,
    PullRequest,
    Workspace,
    utcnow,
)
from .audit import log_event
from .documents import extract_pdf_text, matrix_to_text, parse_responsibility_matrix
from .llm import get_analyzer

logger = logging.getLogger("regloop.pipeline")


def _set_status(db, workspace: Workspace, status: str, detail: str = "") -> None:
    workspace.status = status
    workspace.status_detail = detail
    db.commit()


def run_analysis(workspace_id: int, model: str | None = None) -> None:
    db = SessionLocal()
    try:
        workspace = db.get(Workspace, workspace_id)
        if workspace is None:
            return
        analyzer = get_analyzer(model)
        workspace.llm_mode = f"openai:{analyzer.model}" if analyzer.mode == "openai" else analyzer.mode
        db.commit()

        docs = db.query(Document).filter(Document.workspace_id == workspace_id).all()
        regulation = next(d for d in docs if d.kind == "regulation")
        policy_docs = [d for d in docs if d.kind == "policy"]
        matrix_doc = next(d for d in docs if d.kind == "matrix")

        mode_detail = f"{analyzer.mode} ({analyzer.model})" if analyzer.mode == "openai" else analyzer.mode
        log_event(
            db, workspace_id, "analysis_started",
            detail=f"AI mode: {mode_detail}. Regulation: {regulation.filename}; "
                   f"{len(policy_docs)} policy document(s); matrix: {matrix_doc.filename}.",
        )

        # ---------------- Stage 1: obligation extraction ----------------
        _set_status(db, workspace, "extracting", "Extracting obligations from regulation…")
        reg_text, _ = extract_pdf_text(regulation.stored_path)
        if not reg_text.strip():
            raise ValueError(
                f"No text could be extracted from '{regulation.filename}'. "
                "Scanned/image-only PDFs are not supported in this prototype."
            )
        raw_obligations = analyzer.extract_obligations(reg_text, regulation.filename)
        if not raw_obligations:
            raise ValueError("No obligations were identified in the regulatory document.")

        obligations: list[Obligation] = []
        for item in raw_obligations:
            ob = Obligation(
                workspace_id=workspace_id,
                statement=str(item.get("statement", "")).strip(),
                citation=str(item.get("citation", "")).strip(),
                confidence=max(0.0, min(1.0, float(item.get("confidence", 0.5)))),
                domain=str(item.get("domain", "")).strip(),
            )
            db.add(ob)
            obligations.append(ob)
        db.commit()
        for ob in obligations:
            log_event(
                db, workspace_id, "obligation_extracted",
                detail=f"[{ob.citation}] {ob.statement[:160]}",
                entity_type="obligation", entity_id=ob.id, actor="ai",
            )

        # ---------------- Stage 2: mapping + gap analysis ----------------
        _set_status(db, workspace, "mapping",
                    f"Mapping {len(obligations)} obligations to policies and detecting gaps…")
        policies = []
        for doc in policy_docs:
            text, _ = extract_pdf_text(doc.stored_path)
            policies.append({"id": doc.id, "name": doc.filename, "text": text})
        policy_by_id = {p["id"]: p for p in policies}

        obligation_payload = [
            {"id": ob.id, "statement": ob.statement, "citation": ob.citation, "domain": ob.domain}
            for ob in obligations
        ]
        assessments = analyzer.map_and_assess(obligation_payload, policies)
        assessment_by_id = {a["obligation_id"]: a for a in assessments}

        ob_by_id = {ob.id: ob for ob in obligations}
        gap_items: list[dict] = []
        for ob in obligations:
            assessment = assessment_by_id.get(ob.id)
            if assessment is None:
                assessment = {
                    "mappings": [],
                    "coverage_status": "not_covered",
                    "gap_reasoning": "The AI did not return an assessment for this obligation.",
                    "risk": "medium",
                    "citation": ob.citation,
                }
            for m in assessment.get("mappings", []):
                policy = policy_by_id.get(m.get("policy_id"))
                db.add(PolicyMapping(
                    obligation_id=ob.id,
                    document_id=policy["id"] if policy else None,
                    policy_name=policy["name"] if policy else "Unknown policy",
                    section=str(m.get("section", "")).strip(),
                    excerpt=str(m.get("excerpt", "")).strip(),
                    confidence=max(0.0, min(1.0, float(m.get("confidence", 0.5)))),
                ))
            status = assessment.get("coverage_status", "not_covered")
            if status not in ("fully_covered", "partially_covered", "not_covered"):
                status = "not_covered"
            risk = assessment.get("risk", "medium")
            if risk not in ("high", "medium", "low"):
                risk = "medium"
            db.add(GapAnalysis(
                obligation_id=ob.id,
                coverage_status=status,
                reasoning=str(assessment.get("gap_reasoning", "")).strip(),
                risk=risk,
                citation=str(assessment.get("citation", ob.citation)).strip(),
            ))
            db.commit()
            log_event(
                db, workspace_id, "gap_assessed",
                detail=f"{status} (risk: {risk}) — obligation [{ob.citation}]",
                entity_type="obligation", entity_id=ob.id, actor="ai",
            )
            if status != "fully_covered":
                gap_items.append({
                    "obligation_id": ob.id,
                    "statement": ob.statement,
                    "citation": assessment.get("citation", ob.citation),
                    "domain": ob.domain,
                    "coverage_status": status,
                    "gap_reasoning": assessment.get("gap_reasoning", ""),
                    "risk": risk,
                    "mappings": assessment.get("mappings", []),
                })

        # ---------------- Stage 3: pull request generation ----------------
        if gap_items:
            _set_status(db, workspace, "generating_prs",
                        f"Generating policy pull requests for {len(gap_items)} gap(s)…")
            matrix_rows = parse_responsibility_matrix(matrix_doc.stored_path)
            matrix_text = matrix_to_text(matrix_rows)
            prs = analyzer.generate_prs(gap_items, policies, matrix_text)
            for pr in prs:
                ob = ob_by_id.get(pr.get("obligation_id"))
                if ob is None:
                    continue
                policy = policy_by_id.get(pr.get("target_policy_id"))
                row = PullRequest(
                    obligation_id=ob.id,
                    target_document_id=policy["id"] if policy else None,
                    target_policy_name=policy["name"] if policy else "New policy document",
                    title=str(pr.get("title", "")).strip() or f"Policy amendment for {ob.citation}",
                    gap_description=str(pr.get("gap_description", "")).strip(),
                    proposed_amendment=str(pr.get("proposed_amendment", "")).strip(),
                    before_text=str(pr.get("before_text", "")).strip(),
                    after_text=str(pr.get("after_text", "")).strip(),
                    regulatory_citation=str(pr.get("regulatory_citation", ob.citation)).strip(),
                    suggested_owner=str(pr.get("suggested_owner", "")).strip(),
                    risk=pr.get("risk") if pr.get("risk") in ("high", "medium", "low") else "medium",
                    confidence=max(0.0, min(1.0, float(pr.get("confidence", 0.5)))),
                )
                db.add(row)
                db.commit()
                log_event(
                    db, workspace_id, "pull_request_generated",
                    detail=f"PR #{row.id}: {row.title} (owner: {row.suggested_owner}, "
                           f"risk: {row.risk})",
                    entity_type="pull_request", entity_id=row.id, actor="ai",
                )

        workspace.analyzed_at = utcnow()
        _set_status(db, workspace, "complete",
                    f"{len(obligations)} obligations, {len(gap_items)} gap(s) requiring review.")
        log_event(db, workspace_id, "analysis_completed",
                  detail=workspace.status_detail)
    except Exception as exc:  # noqa: BLE001 — surface any pipeline failure to the UI
        logger.error("Analysis failed for workspace %s:\n%s", workspace_id, traceback.format_exc())
        db.rollback()
        workspace = db.get(Workspace, workspace_id)
        if workspace is not None:
            _set_status(db, workspace, "failed", f"{type(exc).__name__}: {exc}")
            log_event(db, workspace_id, "analysis_failed", detail=str(exc))
    finally:
        db.close()
