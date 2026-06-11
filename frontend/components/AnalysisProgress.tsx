"use client";

import { useEffect, useRef, useState } from "react";
import { Workspace } from "@/lib/api";

const STAGES: { key: Workspace["status"]; label: string; detail: string }[] = [
  { key: "extracting",     label: "Extracting obligations",         detail: "Reading regulatory text" },
  { key: "mapping",        label: "Mapping to internal policies",   detail: "Detecting gaps" },
  { key: "generating_prs", label: "Drafting policy pull requests",  detail: "Writing amendments" },
];

const ORDER = ["extracting", "mapping", "generating_prs", "complete"];

/** Map pipeline stage → target percentage (0–1) */
function stageToTarget(status: string): number {
  const i = Math.max(0, ORDER.indexOf(status));
  // extracting→15%, mapping→48%, generating_prs→81%, complete→100%
  return [0.15, 0.48, 0.81, 1.0][Math.min(i, 3)];
}

/** Easing: ease-out cubic */
function easeOut(t: number) {
  return 1 - Math.pow(1 - t, 3);
}

export default function AnalysisProgress({ workspace }: { workspace: Workspace }) {
  const target = stageToTarget(workspace.status);
  const [display, setDisplay] = useState(0);       // animated number shown in ring
  const [current, setCurrent] = useState(0);       // smooth arc value
  const prevTarget = useRef(0);
  const rafRef = useRef<number | null>(null);

  /* Animate number + arc whenever target changes */
  useEffect(() => {
    const from = prevTarget.current;
    const to = target;
    if (from === to) return;
    prevTarget.current = to;

    const DURATION = 1800; // ms
    const startTime = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / DURATION);
      const easedT = easeOut(t);
      const val = from + (to - from) * easedT;
      setCurrent(val);
      setDisplay(Math.round(val * 100));
      if (t < 1) {
        rafRef.current = requestAnimationFrame(tick);
      }
    };

    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(tick);
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); };
  }, [target]);

  const currentStageIdx = Math.max(0, ORDER.indexOf(workspace.status));

  const R = 40;
  const C = 2 * Math.PI * R;
  const offset = C * (1 - current);

  return (
    <div className="card pipeline-card anim">
      <div className="ring-wrap">

        {/* ── Ring ── */}
        <div className="ring">
          <svg width="92" height="92" viewBox="0 0 92 92" style={{ overflow: "visible" }}>
            <defs>
              <linearGradient id="ringGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#3fe0c5" />
                <stop offset="100%" stopColor="#7b8cff" />
              </linearGradient>
              <linearGradient id="spinGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#7b8cff" stopOpacity="0.18" />
                <stop offset="100%" stopColor="#3fe0c5" stopOpacity="0.04" />
              </linearGradient>
            </defs>

            {/* Outer spinning halo */}
            <g style={{ animation: "spin 2.8s linear infinite", transformOrigin: "46px 46px" }}>
              <circle
                cx="46" cy="46" r={R + 6}
                fill="none"
                stroke="url(#spinGrad)"
                strokeWidth="3"
                strokeDasharray={`${C * 0.35} ${C * 0.65}`}
                strokeLinecap="round"
              />
            </g>

            {/* Counter-spinning second halo (slower) */}
            <g style={{ animation: "spin-reverse 4.5s linear infinite", transformOrigin: "46px 46px" }}>
              <circle
                cx="46" cy="46" r={R + 10}
                fill="none"
                stroke="url(#spinGrad)"
                strokeWidth="1.5"
                strokeDasharray={`${C * 0.18} ${C * 0.82}`}
                strokeLinecap="round"
                opacity="0.5"
              />
            </g>

            {/* Track */}
            <circle
              cx="46" cy="46" r={R}
              fill="none"
              strokeWidth="7"
              stroke="rgba(148,170,210,0.13)"
              style={{ transform: "rotate(-90deg)", transformOrigin: "46px 46px" }}
            />

            {/* Progress arc */}
            <circle
              cx="46" cy="46" r={R}
              fill="none"
              strokeWidth="7"
              stroke="url(#ringGrad)"
              strokeLinecap="round"
              strokeDasharray={C}
              strokeDashoffset={offset}
              style={{ transform: "rotate(-90deg)", transformOrigin: "46px 46px" }}
            />
          </svg>

          {/* Counting number */}
          <span className="ring-label">{display}%</span>
        </div>

        {/* ── Stage list ── */}
        <ul className="stage-list">
          {STAGES.map((stage, i) => {
            const cls = i < currentStageIdx ? "done" : i === currentStageIdx ? "active" : "";
            return (
              <li key={stage.key} className={cls}>
                <span className="stage-dot">{cls === "done" ? "✓" : `0${i + 1}`}</span>
                <span>
                  {stage.label}
                  {cls === "active" && (
                    <small style={{ display: "block", color: "var(--muted)", fontWeight: 400, fontSize: "0.75rem", marginTop: 1 }}>
                      {stage.detail}…
                    </small>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="status-line">{workspace.status_detail || "Working…"}</div>
      <p className="muted small mt-14" style={{ marginBottom: 0 }}>
        AI engine: <b style={{ color: "var(--text)" }}>{workspace.llm_mode || "…"}</b> — this view
        refreshes automatically. Nothing is applied without human review.
      </p>
    </div>
  );
}
