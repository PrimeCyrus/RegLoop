"use client";

import { useState } from "react";
import { api, fmtDate, pct, PullRequest } from "@/lib/api";
import { RiskBadge } from "./ObligationsTab";

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    open: "badge-blue",
    approved: "badge-green",
    rejected: "badge-red",
    modified: "badge-amber",
    escalated: "badge-purple",
  };
  return <span className={`badge ${map[status] ?? "badge-gray"}`}>{status.toUpperCase()}</span>;
}

function PullRequestCard({
  pr,
  delay,
  reviewerName,
  onUpdated,
}: {
  pr: PullRequest;
  delay: string;
  reviewerName: string;
  onUpdated: (pr: PullRequest) => void;
}) {
  // open/modified/escalated accept full review actions; approved still accepts
  // a modification (which reopens the PR as "modified"); rejected is terminal.
  const isFullyActionable =
    pr.status === "open" || pr.status === "modified" || pr.status === "escalated";
  const isResolved = pr.status === "approved" || pr.status === "rejected";
  const [expanded, setExpanded] = useState(!isResolved);
  const [comment, setComment] = useState("");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(pr.after_text || pr.proposed_amendment);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const act = async (action: string, modified?: string) => {
    setBusy(true);
    setError("");
    try {
      const updated = await api.reviewPullRequest(pr.id, {
        action,
        comment,
        modified_amendment: modified ?? "",
        reviewer: reviewerName,
      });
      onUpdated(updated);
      setComment("");
      setEditing(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Review action failed");
    } finally {
      setBusy(false);
    }
  };

  /* Collapsed view for resolved PRs */
  if (isResolved && !expanded) {
    return (
      <div
        className={`card anim ${delay} pr-resolved`}
        onClick={() => setExpanded(true)}
        style={{ cursor: "pointer" }}
      >
        <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span className="num" style={{ color: "var(--accent)", fontSize: "0.75rem" }}>
              PR-{String(pr.id).padStart(2, "0")}
            </span>
            <span style={{ fontWeight: 500, fontSize: "0.875rem" }}>{pr.title}</span>
          </span>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <StatusBadge status={pr.status} />
            <span style={{ color: "var(--muted)", fontSize: "0.75rem" }}>▾ show details</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`card anim ${delay}`}>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h3 style={{ margin: 0 }}>
          <span className="num" style={{ color: "var(--accent)" }}>PR-{String(pr.id).padStart(2, "0")}</span>{" "}
          {pr.title}
        </h3>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <StatusBadge status={pr.status} />
          {isResolved && (
            <button
              className="btn btn-sm"
              style={{ padding: "2px 8px", fontSize: "0.7rem" }}
              onClick={() => setExpanded(false)}
            >
              ▴ collapse
            </button>
          )}
        </div>
      </div>

      <div className="pr-meta">
        <span>Target: <b>{pr.target_policy_name}</b></span>
        <span className="cite">{pr.regulatory_citation || "—"}</span>
        <span>Owner: <b>{pr.suggested_owner || "—"}</b></span>
        <RiskBadge risk={pr.risk} />
        <span>AI confidence: <b>{pct(pr.confidence)}</b></span>
      </div>

      <p className="small mt-14" style={{ color: "var(--muted)" }}>
        <b style={{ color: "var(--text)" }}>Gap —</b> {pr.gap_description}
      </p>
      <p className="small" style={{ color: "var(--muted)" }}>
        <b style={{ color: "var(--text)" }}>Proposed amendment —</b> {pr.proposed_amendment}
      </p>

      <div className="diff">
        <div className="diff-pane diff-before">
          <div className="diff-label">− Before · current policy</div>
          {pr.before_text || "(policy is silent on this obligation)"}
        </div>
        <div className="diff-pane diff-after">
          <div className="diff-label">+ After · proposed</div>
          {pr.after_text || pr.proposed_amendment}
        </div>
      </div>

      {pr.review_actions.length > 0 && (
        <div className="review-history">
          <b>Review history</b>
          {pr.review_actions.map((a) => (
            <div key={a.id} className="kv">
              <b>{a.action.toUpperCase()}</b> by {a.reviewer}
              <span className="cite"> · {fmtDate(a.created_at)}</span>
              {a.comment && <> — “{a.comment}”</>}
            </div>
          ))}
        </div>
      )}

      {error && <div className="alert-error mt-14">{error}</div>}

      {editing && (
        <div className="mt-14">
          <textarea
            className="amend"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Edit the proposed amendment…"
          />
          <div className="row mt-8">
            <button
              className="btn btn-primary btn-sm"
              disabled={busy || !draft.trim()}
              onClick={() => void act("modify", draft)}
            >
              Save modified amendment
            </button>
            <button className="btn btn-sm" disabled={busy} onClick={() => setEditing(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {isFullyActionable && !editing && (
        <div className="mt-14">
          {pr.status === "escalated" && (
            <p className="small" style={{ color: "var(--purple)", marginTop: 0, marginBottom: 8 }}>
              ⚑ Escalated — awaiting senior decision.
            </p>
          )}
          <input
            className="comment"
            placeholder="Optional reviewer comment…"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
          <div className="row mt-8">
            <button className="btn btn-sm btn-approve" disabled={busy} onClick={() => void act("approve")}>
              ✓ Approve
            </button>
            <button className="btn btn-sm btn-reject" disabled={busy} onClick={() => void act("reject")}>
              ✗ Reject
            </button>
            <button className="btn btn-sm" disabled={busy} onClick={() => setEditing(true)}>
              ✎ Modify
            </button>
            {pr.status !== "escalated" && (
              <button className="btn btn-sm btn-escalate" disabled={busy} onClick={() => void act("escalate")}>
                ⚑ Escalate
              </button>
            )}
          </div>
        </div>
      )}

      {pr.status === "approved" && !editing && (
        <div className="row mt-14">
          <button className="btn btn-sm" disabled={busy} onClick={() => setEditing(true)}>
            ✎ Submit a modification
          </button>
          <span className="muted small">
            Approved decisions can still be amended — every action is audit-logged.
          </span>
        </div>
      )}
    </div>
  );
}

export default function PullRequestsTab({
  pullRequests,
  reviewerName,
  onUpdated,
}: {
  pullRequests: PullRequest[];
  reviewerName: string;
  onUpdated: (pr: PullRequest) => void;
}) {
  if (pullRequests.length === 0)
    return (
      <div className="card anim">
        <div className="empty">No policy pull requests — no gaps required a policy amendment.</div>
      </div>
    );
  const open = pullRequests.filter(
    (pr) => pr.status === "open" || pr.status === "modified" || pr.status === "escalated"
  ).length;
  return (
    <>
      <p className="muted small anim d1" style={{ marginTop: 0, marginBottom: 16 }}>
        {pullRequests.length} policy pull request(s) · {open} awaiting review. AI recommendations
        are never auto-accepted — every change requires a human decision.
      </p>
      {pullRequests.map((pr, i) => (
        <PullRequestCard
          key={pr.id}
          pr={pr}
          delay={`d${Math.min(4, i + 1)}`}
          reviewerName={reviewerName}
          onUpdated={onUpdated}
        />
      ))}
    </>
  );
}
