"use client";

import { AuditEvent, fmtDate, TraceRow } from "@/lib/api";
import { CoverageBadge, RiskBadge } from "./ObligationsTab";
import { useResizableTable } from "./useResizableTable";

function ActorBadge({ actor }: { actor: string }) {
  const map: Record<string, string> = {
    ai: "badge-purple",
    human: "badge-blue",
    system: "badge-gray",
  };
  return <span className={`badge badge-plain ${map[actor] ?? "badge-gray"}`}>{actor}</span>;
}

export default function AuditTab({
  trace,
  events,
  workspaceName,
  workspaceId,
}: {
  trace: TraceRow[];
  events: AuditEvent[];
  workspaceName: string;
  workspaceId: number;
}) {
  const traceTable = useResizableTable(10);
  const eventTable = useResizableTable(5);

  const traceHeaders = [
    "ID",
    "Source",
    "Obligation",
    "Citation",
    "Policy mapping",
    "Coverage",
    "Risk",
    "Decision",
    "Owner",
    "Timestamp",
  ];

  const eventHeaders = ["#", "Timestamp", "Event", "Actor", "Detail"];

  return (
    <>
      {/* Workspace context banner */}
      <div className="audit-workspace-banner anim">
        <div className="audit-workspace-icon">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 2L3 6v6c0 5.25 3.75 10.15 9 11.35C17.25 22.15 21 17.25 21 12V6L12 2z" />
            <polyline points="9 12 11 14 15 10" />
          </svg>
        </div>
        <div>
          <div className="audit-workspace-name">{workspaceName}</div>
          <div className="audit-workspace-sub">Workspace #{workspaceId} · Audit records are scoped to this review only</div>
        </div>
      </div>

      <div className="card anim d1">
        <h2>End-to-end traceability</h2>
        <p className="sub">
          Regulatory source → obligation → policy mapping → gap → amendment → human decision → owner.
        </p>
        {trace.length === 0 ? (
          <div className="empty">No traceability records yet — run an analysis first.</div>
        ) : (
          <div className="table-wrap">
            <table ref={traceTable.tableRef} className={traceTable.widths.length > 0 ? "resizable-active" : ""}>
              <thead>
                <tr>
                  {traceHeaders.map((h, i) => (
                    <th key={h} style={traceTable.widths[i] ? { width: traceTable.widths[i] } : undefined}>
                      {h}
                      <div
                        className="col-resize-handle"
                        onMouseDown={(e) => traceTable.handleMouseDown(e, i)}
                      />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {trace.map((row) => (
                  <tr key={row.obligation_id}>
                    <td className="num">OB-{String(row.obligation_id).padStart(2, "0")}</td>
                    <td
                      className="cite"
                      style={{
                        maxWidth: 120,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                      title={row.regulatory_source}
                    >
                      {row.regulatory_source}
                    </td>
                    <td className="small" style={{ maxWidth: 250, overflowWrap: "break-word" }}>
                      {row.obligation}
                    </td>
                    <td className="cite" style={{ maxWidth: 120, overflowWrap: "break-word" }}>
                      {row.citation || "—"}
                    </td>
                    <td className="small muted" style={{ maxWidth: 190, overflowWrap: "break-word" }}>
                      {row.policy_mapping}
                    </td>
                    <td><CoverageBadge status={row.coverage_status} /></td>
                    <td><RiskBadge risk={row.risk} /></td>
                    <td className="small">{row.review_decision}</td>
                    <td className="small">{row.responsible_owner || "—"}</td>
                    <td className="cite">{fmtDate(row.last_updated)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card anim d2">
        <h2>Audit event log</h2>
        <p className="sub">
          Every system, AI and human action recorded for workspace #{workspaceId} ({events.length} events).
        </p>
        <div className="table-wrap">
          <table ref={eventTable.tableRef} className={eventTable.widths.length > 0 ? "resizable-active" : ""}>
            <thead>
              <tr>
                {eventHeaders.map((h, i) => (
                  <th key={h} style={eventTable.widths[i] ? { width: eventTable.widths[i] } : undefined}>
                    {h}
                    <div
                      className="col-resize-handle"
                      onMouseDown={(e) => eventTable.handleMouseDown(e, i)}
                    />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {events.map((e, idx) => (
                <tr key={e.id}>
                  <td className="num">{idx + 1}</td>
                  <td className="cite">{fmtDate(e.created_at)}</td>
                  <td>
                    <span className="badge badge-gray badge-plain mono">{e.event_type}</span>
                  </td>
                  <td><ActorBadge actor={e.actor} /></td>
                  <td className="small muted" style={{ maxWidth: 460 }}>{e.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
