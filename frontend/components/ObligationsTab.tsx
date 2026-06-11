"use client";

import { Fragment, useState } from "react";
import { Obligation, pct } from "@/lib/api";
import { useResizableTable } from "./useResizableTable";

export function CoverageBadge({ status }: { status: string }) {
  if (status === "fully_covered") return <span className="badge badge-green">Fully covered</span>;
  if (status === "partially_covered") return <span className="badge badge-amber">Partial</span>;
  if (status === "not_covered") return <span className="badge badge-red">Not covered</span>;
  return <span className="badge badge-gray">—</span>;
}

export function RiskBadge({ risk }: { risk: string }) {
  if (risk === "high") return <span className="badge badge-red">High</span>;
  if (risk === "medium") return <span className="badge badge-amber">Medium</span>;
  if (risk === "low") return <span className="badge badge-green">Low</span>;
  return <span className="badge badge-gray">—</span>;
}

export function ConfMeter({ value }: { value: number }) {
  return (
    <span className="conf-meter">
      <span className="conf-track">
        <span className="conf-fill" style={{ width: `${Math.round(value * 100)}%`, display: "block" }} />
      </span>
      {pct(value)}
    </span>
  );
}

export default function ObligationsTab({ obligations }: { obligations: Obligation[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const { tableRef, widths, handleMouseDown } = useResizableTable(7);

  if (obligations.length === 0)
    return <div className="card anim"><div className="empty">No obligations extracted.</div></div>;

  const headers = ["ID", "Obligation", "Citation", "Domain", "Confidence", "Maps", "Coverage"];

  return (
    <div className="card anim d2">
      <h2>Extracted obligations & policy mapping</h2>
      <p className="sub">Select a row to inspect matched policy sections and supporting excerpts.</p>
      <div className="table-wrap">
        <table ref={tableRef} className={widths.length > 0 ? "resizable-active" : ""}>
          <thead>
            <tr>
              {headers.map((h, i) => (
                <th key={h} style={widths[i] ? { width: widths[i] } : undefined}>
                  {h}
                  <div
                    className="col-resize-handle"
                    onMouseDown={(e) => handleMouseDown(e, i)}
                  />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {obligations.map((ob) => (
              <Fragment key={ob.id}>
                <tr className="clickable" onClick={() => setOpen(open === ob.id ? null : ob.id)}>
                  <td className="num">OB-{String(ob.id).padStart(2, "0")}</td>
                  <td style={{ maxWidth: 420 }}>{ob.statement}</td>
                  <td className="cite">{ob.citation || "—"}</td>
                  <td>
                    <span className="badge badge-blue badge-plain">{ob.domain || "General"}</span>
                  </td>
                  <td><ConfMeter value={ob.confidence} /></td>
                  <td className="num">{ob.mappings.length}</td>
                  <td><CoverageBadge status={ob.gap?.coverage_status ?? ""} /></td>
                </tr>
                {open === ob.id && (
                  <tr className="detail-row">
                    <td colSpan={7}>
                      {ob.mappings.length === 0 ? (
                        <p className="muted small" style={{ margin: 0 }}>
                          No relevant policy section was found for this obligation.
                        </p>
                      ) : (
                        ob.mappings.map((m) => (
                          <div key={m.id} style={{ marginBottom: 12 }}>
                            <div className="kv">
                              <b>{m.policy_name}</b>
                              {m.section ? <span className="cite"> · {m.section}</span> : ""} · mapping
                              confidence <b>{pct(m.confidence)}</b>
                            </div>
                            <blockquote className="excerpt">“{m.excerpt}”</blockquote>
                          </div>
                        ))
                      )}
                      {ob.gap && (
                        <div className="kv mt-8">
                          <b>Gap assessment —</b> {ob.gap.reasoning}
                        </div>
                      )}
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
