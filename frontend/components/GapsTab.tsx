"use client";

import { Obligation } from "@/lib/api";
import { CoverageBadge, RiskBadge } from "./ObligationsTab";
import { useResizableTable } from "./useResizableTable";

function Donut({ fully, partial, none }: { fully: number; partial: number; none: number }) {
  const total = Math.max(1, fully + partial + none);
  const R = 52;
  const C = 2 * Math.PI * R;
  const seg = (n: number) => (n / total) * C;
  const gap = total > 1 ? 3 : 0;

  let offset = 0;
  const arcs: { len: number; color: string }[] = [
    { len: seg(fully), color: "var(--green)" },
    { len: seg(partial), color: "var(--amber)" },
    { len: seg(none), color: "var(--red)" },
  ];

  return (
    <svg width="140" height="140" viewBox="0 0 140 140" style={{ transform: "rotate(-90deg)" }}>
      <circle cx="70" cy="70" r={R} fill="none" stroke="rgba(148,170,210,0.1)" strokeWidth="14" />
      {arcs.map((a, i) => {
        const el = a.len > 0 && (
          <circle
            key={i}
            cx="70"
            cy="70"
            r={R}
            fill="none"
            stroke={a.color}
            strokeWidth="14"
            strokeDasharray={`${Math.max(0.1, a.len - gap)} ${C}`}
            strokeDashoffset={-offset}
            strokeLinecap="round"
          />
        );
        offset += a.len;
        return el;
      })}
      <text
        x="70"
        y="70"
        textAnchor="middle"
        dominantBaseline="central"
        transform="rotate(90 70 70)"
        fill="var(--text)"
        fontFamily="var(--font-display)"
        fontWeight="700"
        fontSize="26"
      >
        {Math.round((fully / total) * 100)}%
      </text>
    </svg>
  );
}

export default function GapsTab({ obligations }: { obligations: Obligation[] }) {
  const assessed = obligations.filter((o) => o.gap);
  const counts = {
    fully: assessed.filter((o) => o.gap!.coverage_status === "fully_covered").length,
    partial: assessed.filter((o) => o.gap!.coverage_status === "partially_covered").length,
    none: assessed.filter((o) => o.gap!.coverage_status === "not_covered").length,
    high: assessed.filter(
      (o) => o.gap!.risk === "high" && o.gap!.coverage_status !== "fully_covered"
    ).length,
  };
  const gaps = assessed.filter((o) => o.gap!.coverage_status !== "fully_covered");
  const riskOrder = { high: 0, medium: 1, low: 2, "": 3 } as Record<string, number>;
  gaps.sort((a, b) => riskOrder[a.gap!.risk] - riskOrder[b.gap!.risk]);

  const { tableRef, widths, handleMouseDown } = useResizableTable(5);
  const headers = ["Obligation", "Citation", "Coverage", "Risk", "Why the policy falls short"];

  return (
    <>
      <div className="grid-4 anim d1" style={{ marginBottom: 18 }}>
        <div className="stat" style={{ "--stat-color": "var(--green)" } as React.CSSProperties}>
          <div className="label">Fully covered</div>
          <div className="value">{counts.fully}</div>
        </div>
        <div className="stat" style={{ "--stat-color": "var(--amber)" } as React.CSSProperties}>
          <div className="label">Partially covered</div>
          <div className="value">{counts.partial}</div>
        </div>
        <div className="stat" style={{ "--stat-color": "var(--red)" } as React.CSSProperties}>
          <div className="label">Not covered</div>
          <div className="value">{counts.none}</div>
        </div>
        <div className="stat" style={{ "--stat-color": "var(--red)" } as React.CSSProperties}>
          <div className="label">High-risk gaps</div>
          <div className="value">{counts.high}</div>
        </div>
      </div>

      <div className="card anim d2">
        <div className="donut-row">
          <Donut fully={counts.fully} partial={counts.partial} none={counts.none} />
          <div>
            <h2>Coverage posture</h2>
            <p className="sub" style={{ marginBottom: 12 }}>
              Share of regulatory obligations fully satisfied by current internal policies.
            </p>
            <div className="legend">
              <span><span className="swatch" style={{ background: "var(--green)" }} />Fully covered — no action required</span>
              <span><span className="swatch" style={{ background: "var(--amber)" }} />Partially covered — policy lags the regulation</span>
              <span><span className="swatch" style={{ background: "var(--red)" }} />Not covered — new provision required</span>
            </div>
          </div>
        </div>
      </div>

      <div className="card anim d3">
        <h2>Detected gaps</h2>
        <p className="sub">Obligations with insufficient policy coverage, ordered by risk.</p>
        {gaps.length === 0 ? (
          <div className="empty">No gaps detected — all obligations are fully covered.</div>
        ) : (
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
                {gaps.map((ob) => (
                  <tr key={ob.id}>
                    <td style={{ maxWidth: 330 }}>{ob.statement}</td>
                    <td className="cite">{ob.gap!.citation || ob.citation || "—"}</td>
                    <td><CoverageBadge status={ob.gap!.coverage_status} /></td>
                    <td><RiskBadge risk={ob.gap!.risk} /></td>
                    <td className="small muted" style={{ maxWidth: 360 }}>{ob.gap!.reasoning}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
