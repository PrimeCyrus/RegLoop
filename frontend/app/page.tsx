"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  api,
  AuditEvent,
  Obligation,
  PullRequest,
  TraceRow,
  Workspace,
} from "@/lib/api";
import AnalysisProgress from "@/components/AnalysisProgress";
import AuditTab from "@/components/AuditTab";
import GapsTab from "@/components/GapsTab";
import ObligationsTab from "@/components/ObligationsTab";
import PullRequestsTab from "@/components/PullRequestsTab";
import UploadWorkspace from "@/components/UploadWorkspace";

const RUNNING = ["extracting", "mapping", "generating_prs"];
type Tab = "obligations" | "gaps" | "prs" | "audit";

function LoopMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 2L3 6v6c0 5.25 3.75 10.15 9 11.35C17.25 22.15 21 17.25 21 12V6L12 2z" />
      <polyline points="9 12 11 14 15 10" />
    </svg>
  );
}

function SunIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2" />
      <path d="M12 20v2" />
      <path d="m4.93 4.93 1.41 1.41" />
      <path d="m17.66 17.66 1.41 1.41" />
      <path d="M2 12h2" />
      <path d="M20 12h2" />
      <path d="m6.34 17.66-1.41 1.41" />
      <path d="m19.07 4.93-1.41 1.41" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
    </svg>
  );
}

function SidebarIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
      <line x1="9" y1="3" x2="9" y2="21" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 6h18" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
      <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
    </svg>
  );
}

function FolderIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
      <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
    </svg>
  );
}

export default function Home() {
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [aiMode, setAiMode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>("obligations");
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [sidebarWidth, setSidebarWidth] = useState(264);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [selectedModel, setSelectedModel] = useState<string>("");
  const [defaultModel, setDefaultModel] = useState<string>("");
  const [isMock, setIsMock] = useState<boolean>(true);
  const widthRef = useRef(sidebarWidth);
  const [reviewerName, setReviewerName] = useState<string>("");
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [renamingId, setRenamingId] = useState<number | null>(null);
  const [wsNameDraft, setWsNameDraft] = useState("");
  const [wsListCollapsed, setWsListCollapsed] = useState(false);

  // Keep the sidebar folder list in sync with any single-workspace update.
  const syncList = useCallback((ws: Workspace) => {
    setWorkspaces((prev) => {
      const i = prev.findIndex((w) => w.id === ws.id);
      if (i === -1) return [ws, ...prev];
      const copy = [...prev];
      copy[i] = ws;
      return copy;
    });
  }, []);

  useEffect(() => {
    const savedCollapsed = localStorage.getItem("sidebarCollapsed");
    if (savedCollapsed === "true") {
      setSidebarCollapsed(true);
    }
    if (localStorage.getItem("wsListCollapsed") === "true") {
      setWsListCollapsed(true);
    }
  }, []);

  const toggleWsList = () => {
    setWsListCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem("wsListCollapsed", String(next));
      return next;
    });
  };

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem("sidebarCollapsed", String(next));
      return next;
    });
  };

  const handleModelChange = (model: string) => {
    setSelectedModel(model);
    localStorage.setItem("selectedModel", model);
    setAiMode((prev) => {
      if (prev.startsWith("OpenAI")) return `OpenAI · ${model}`;
      return prev;
    });
  };

  useEffect(() => {
    const savedWidth = localStorage.getItem("sidebarWidth");
    if (savedWidth) {
      const parsed = parseInt(savedWidth, 10);
      setSidebarWidth(parsed);
      widthRef.current = parsed;
    }
  }, []);

  const startResizing = useCallback((mouseDownEvent: React.MouseEvent) => {
    mouseDownEvent.preventDefault();
    setIsDragging(true);
  }, []);

  useEffect(() => {
    if (!isDragging) return;

    const handleMouseMove = (e: MouseEvent) => {
      const newWidth = Math.max(180, Math.min(480, e.clientX));
      setSidebarWidth(newWidth);
      widthRef.current = newWidth;
    };

    const handleMouseUp = () => {
      setIsDragging(false);
      localStorage.setItem("sidebarWidth", String(widthRef.current));
    };

    document.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("mouseup", handleMouseUp);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";

    return () => {
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
  }, [isDragging]);

  const [obligations, setObligations] = useState<Obligation[]>([]);
  const [pullRequests, setPullRequests] = useState<PullRequest[]>([]);
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);
  const [trace, setTrace] = useState<TraceRow[]>([]);

  const refreshWorkspace = useCallback(async (id: number) => {
    try {
      const ws = await api.getWorkspace(id);
      setWorkspace(ws);
      syncList(ws);
      return ws;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load workspace");
      return null;
    }
  }, [syncList]);

  const loadResults = useCallback(async (id: number) => {
    const [obs, prs, events, traceRows] = await Promise.all([
      api.listObligations(id),
      api.listPullRequests(id),
      api.auditTrail(id),
      api.trace(id),
    ]);
    setObligations(obs);
    setPullRequests(prs);
    setAuditEvents(events);
    setTrace(traceRows);
  }, []);

  useEffect(() => {
    const savedTheme = localStorage.getItem("theme") as "dark" | "light" | null;
    if (savedTheme) {
      setTheme(savedTheme);
      document.documentElement.setAttribute("data-theme", savedTheme);
    }
    const savedName = localStorage.getItem("reviewerName") || "";
    setReviewerName(savedName);
    setNameDraft(savedName);
  }, []);

  const saveReviewerName = () => {
    const trimmed = nameDraft.trim();
    setReviewerName(trimmed);
    localStorage.setItem("reviewerName", trimmed);
    setEditingName(false);
  };

  const toggleTheme = () => {
    const nextTheme = theme === "dark" ? "light" : "dark";
    setTheme(nextTheme);
    document.documentElement.setAttribute("data-theme", nextTheme);
    localStorage.setItem("theme", nextTheme);
  };

  useEffect(() => {
    (async () => {
      try {
        const health = await api.health();
        const mockMode = health.ai_mode !== "openai";
        setIsMock(mockMode);
        const defModel = health.model || "gpt-5-nano";
        setDefaultModel(defModel);

        const savedModel = localStorage.getItem("selectedModel");
        const activeModel = savedModel || defModel;
        setSelectedModel(activeModel);

        setAiMode(
          mockMode
            ? "Mock · offline"
            : `OpenAI · ${activeModel}`
        );
        const all = await api.listWorkspaces();
        const ws = all[0] ?? (await api.createWorkspace("Compliance Review"));
        setWorkspaces(all.length > 0 ? all : [ws]);
        setWorkspace(ws);
        if (ws.status === "complete") await loadResults(ws.id);
      } catch (e) {
        setError(
          e instanceof Error
            ? `Cannot reach the RegLoop backend (${e.message}). Is it running on port 8000?`
            : "Cannot reach the RegLoop backend."
        );
      } finally {
        setLoading(false);
      }
    })();
  }, [loadResults]);

  useEffect(() => {
    if (!workspace || !RUNNING.includes(workspace.status)) return;
    const timer = setInterval(async () => {
      const ws = await refreshWorkspace(workspace.id);
      if (ws && ws.status === "complete") {
        await loadResults(ws.id);
        setTab("obligations");
      }
    }, 2000);
    return () => clearInterval(timer);
  }, [workspace, refreshWorkspace, loadResults]);

  const newReview = async () => {
    setError("");
    try {
      const ws = await api.createWorkspace(`Review ${new Date().toLocaleDateString()}`);
      setWorkspaces((prev) => [ws, ...prev]);
      setWorkspace(ws);
      setObligations([]);
      setPullRequests([]);
      setAuditEvents([]);
      setTrace([]);
      setTab("obligations");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create workspace");
    }
  };

  const openWorkspace = async (id: number) => {
    if (workspace?.id === id) return;
    setError("");
    try {
      const ws = await api.getWorkspace(id);
      setWorkspace(ws);
      syncList(ws);
      setObligations([]);
      setPullRequests([]);
      setAuditEvents([]);
      setTrace([]);
      setTab("obligations");
      if (ws.status === "complete") await loadResults(ws.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not open workspace");
    }
  };

  const deleteWorkspaceAction = async (id: number) => {
    const target = workspaces.find((w) => w.id === id);
    const ok = window.confirm(
      `Delete workspace "${target?.name ?? `#${id}`}" and all of its documents, results and audit logs? This cannot be undone.`
    );
    if (!ok) return;
    setError("");
    try {
      await api.deleteWorkspace(id);
      const remaining = workspaces.filter((w) => w.id !== id);
      setWorkspaces(remaining);
      if (workspace?.id === id) {
        if (remaining.length > 0) {
          await openWorkspace(remaining[0].id);
        } else {
          await newReview();
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Delete failed");
    }
  };

  const submitWorkspaceRename = async (id: number) => {
    const name = wsNameDraft.trim();
    setRenamingId(null);
    const current = workspaces.find((w) => w.id === id);
    if (!name || !current || name === current.name) return;
    try {
      const ws = await api.renameWorkspace(id, name);
      syncList(ws);
      if (workspace?.id === id) setWorkspace(ws);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Rename failed");
    }
  };

  const onPrUpdated = async (pr: PullRequest) => {
    setPullRequests((prev) => prev.map((p) => (p.id === pr.id ? pr : p)));
    if (workspace) {
      const [events, traceRows] = await Promise.all([
        api.auditTrail(workspace.id),
        api.trace(workspace.id),
      ]);
      setAuditEvents(events);
      setTrace(traceRows);
    }
  };

  const status = workspace?.status ?? "draft";
  const isUpload = status === "draft" || status === "failed";
  const isRunning = RUNNING.includes(status);
  const isComplete = status === "complete";

  const gapCount = obligations.filter(
    (o) => o.gap && o.gap.coverage_status !== "fully_covered"
  ).length;
  const openPrs = pullRequests.filter((p) => p.status === "open").length;

  const steps = [
    {
      n: "01",
      label: "Intake",
      hint: "Upload documents",
      state: isUpload ? "active" : "done",
      click: undefined as (() => void) | undefined,
    },
    {
      n: "02",
      label: "AI Analysis",
      hint: "Extract · map · detect",
      state: isRunning ? "active" : isComplete ? "done" : "",
      click: undefined,
    },
    {
      n: "03",
      label: "Human Review",
      hint: "Approve policy PRs",
      state: isComplete && tab !== "audit" ? "active" : "",
      click: isComplete ? () => setTab("obligations") : undefined,
    },
    {
      n: "04",
      label: "Audit & Export",
      hint: "Traceability package",
      state: isComplete && tab === "audit" ? "active" : "",
      click: isComplete ? () => setTab("audit") : undefined,
    },
  ];

  return (
    <div
      className="shell"
      style={{
        gridTemplateColumns: `${sidebarCollapsed ? 0 : sidebarWidth}px minmax(0, 1fr)`,
        transition: "grid-template-columns 0.35s cubic-bezier(0.4, 0, 0.2, 1)",
      }}
    >
      <aside className={`sidebar ${sidebarCollapsed ? "collapsed" : ""}`}>
        <div className="brand" style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "12px", minWidth: 0, flexGrow: 1 }}>
            <div className="brand-mark">
              <LoopMark />
            </div>
            <div className="brand-name">
              Reg<em>Loop</em> AI
            </div>
          </div>
          <button
            className="sidebar-toggle-btn"
            onClick={toggleSidebar}
            title="Collapse sidebar"
            aria-label="Collapse sidebar"
          >
            <SidebarIcon />
          </button>
        </div>
        <div className="brand-sub">Closed-loop regulatory execution</div>

        <ul className="flow">
          {steps.map((s) => (
            <li
              key={s.n}
              className={`${s.state} ${s.click ? "clickable" : ""}`}
            >
              <button className="flow-btn" onClick={s.click} disabled={!s.click && s.state !== "active"}>
                <span className="flow-num">{s.state === "done" ? "✓" : s.n}</span>
                <span className="flow-label">
                  {s.label}
                  <small>{s.hint}</small>
                </span>
              </button>
            </li>
          ))}
        </ul>

        {/* ── Workspace folders ── */}
        <div className="ws-section">
          <div className="ws-section-head">
            <button
              className="ws-collapse"
              onClick={toggleWsList}
              title={wsListCollapsed ? "Expand workspace list" : "Collapse workspace list"}
            >
              <span className={`ws-chevron ${wsListCollapsed ? "" : "open"}`}>▸</span>
              Workspaces ({workspaces.length})
            </button>
            <button className="ws-add" onClick={() => void newReview()} title="New review workspace">
              +
            </button>
          </div>
          {!wsListCollapsed && (
          <ul className="ws-list">
            {workspaces.map((ws) => (
              <li key={ws.id} className={workspace?.id === ws.id ? "active" : ""}>
                {renamingId === ws.id ? (
                  <input
                    className="ws-rename-input"
                    value={wsNameDraft}
                    autoFocus
                    onChange={(e) => setWsNameDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void submitWorkspaceRename(ws.id);
                      if (e.key === "Escape") setRenamingId(null);
                    }}
                    onBlur={() => void submitWorkspaceRename(ws.id)}
                  />
                ) : (
                  <>
                    <button
                      className="ws-btn"
                      onClick={() => void openWorkspace(ws.id)}
                      title={`#${ws.id} · created ${new Date(ws.created_at).toLocaleString()} · ${ws.status}`}
                    >
                      <FolderIcon />
                      <span className="ws-name">{ws.name}</span>
                      <span className={`ws-status ${ws.status}`} />
                    </button>
                    <button
                      className="ws-edit"
                      title="Rename workspace"
                      onClick={() => {
                        setRenamingId(ws.id);
                        setWsNameDraft(ws.name);
                      }}
                    >
                      ✎
                    </button>
                    <button
                      className="ws-edit ws-delete"
                      title="Delete workspace"
                      onClick={() => void deleteWorkspaceAction(ws.id)}
                    >
                      <TrashIcon />
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
          )}
        </div>

        <div className="spacer" />

        {/* ── Reviewer profile ── */}
        <div className="reviewer-profile">
          <div className="reviewer-avatar">
            {reviewerName ? reviewerName.charAt(0).toUpperCase() : "?"}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            {editingName ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <input
                  className="reviewer-name-input"
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") saveReviewerName(); if (e.key === "Escape") setEditingName(false); }}
                  placeholder="Your full name"
                  autoFocus
                />
                <div style={{ display: "flex", gap: 4 }}>
                  <button
                    className="btn btn-primary btn-sm"
                    style={{ flex: 1, fontSize: "0.7rem", padding: "3px 0" }}
                    onClick={saveReviewerName}
                    disabled={!nameDraft.trim()}
                  >
                    Save
                  </button>
                  <button
                    className="btn btn-sm"
                    style={{ fontSize: "0.7rem", padding: "3px 6px" }}
                    onClick={() => setEditingName(false)}
                  >
                    ✕
                  </button>
                </div>
              </div>
            ) : (
              <div
                className="reviewer-name-display"
                onClick={() => { setNameDraft(reviewerName); setEditingName(true); }}
                title="Click to edit your name"
              >
                <span>{reviewerName || <em style={{ color: "var(--muted)" }}>Set your name…</em>}</span>
                <span className="reviewer-edit-hint">✎</span>
              </div>
            )}
            <div style={{ fontSize: "0.68rem", color: "var(--faint)", marginTop: 2 }}>Compliance Reviewer</div>
          </div>
        </div>

        {aiMode && (
          <div className="ai-chip" style={{ flexDirection: "column", gap: "8px" }}>
            <div className="row" style={{ width: "100%", gap: "8px" }}>
              <span className="pulse-dot" />
              <span style={{ fontSize: "11px", fontWeight: "600", textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--faint)" }}>
                AI Engine
              </span>
            </div>
            {isMock ? (
              <span style={{ fontSize: "12.5px", color: "var(--muted)", fontWeight: "500" }}>
                Mock · offline
              </span>
            ) : (
              <div style={{ width: "100%" }}>
                <select
                  value={selectedModel}
                  onChange={(e) => handleModelChange(e.target.value)}
                  className="ai-model-select"
                >
                  <option value={defaultModel}>{defaultModel}</option>
                  {defaultModel !== "gpt-4o" && <option value="gpt-4o">gpt-4o</option>}
                  {defaultModel !== "gpt-4o-mini" && <option value="gpt-4o-mini">gpt-4o-mini</option>}
                  {defaultModel !== "gpt-4-turbo" && <option value="gpt-4-turbo">gpt-4-turbo</option>}
                  {defaultModel !== "gpt-3.5-turbo" && <option value="gpt-3.5-turbo">gpt-3.5-turbo</option>}
                </select>
              </div>
            )}
          </div>
        )}
        <button className="btn" onClick={() => void newReview()}>
          + New review
        </button>
        <div
          className={`sidebar-resizer ${isDragging ? "dragging" : ""}`}
          onMouseDown={startResizing}
        />
      </aside>

      <main className={`main ${sidebarCollapsed ? "sidebar-collapsed" : ""}`}>
        {sidebarCollapsed && (
          <button
            className="sidebar-toggle-btn floating-toggle"
            onClick={toggleSidebar}
            title="Expand sidebar"
            aria-label="Expand sidebar"
          >
            <SidebarIcon />
          </button>
        )}
        {error && <div className="alert-error anim">{error}</div>}
        {loading && <div className="empty">Loading…</div>}

        {!loading && workspace && isUpload && (
          <>
            <div className="page-head anim">
              <div>
                <div className="crumb">Step 01 — Intake</div>
                <h1>Review workspace</h1>
                <div className="sub">
                  Gather the regulation, internal policies and ownership matrix to begin a
                  compliance assessment.
                </div>
              </div>
              <button
                className="theme-toggle"
                onClick={toggleTheme}
                aria-label="Toggle theme"
                title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
              >
                {theme === "dark" ? <SunIcon /> : <MoonIcon />}
              </button>
            </div>
            <UploadWorkspace
              workspace={workspace}
              selectedModel={selectedModel}
              onChanged={() => void refreshWorkspace(workspace.id)}
              onStarted={() => void refreshWorkspace(workspace.id)}
            />
          </>
        )}

        {!loading && workspace && isRunning && (
          <>
            <div className="page-head anim">
              <div>
                <div className="crumb">Step 02 — AI Analysis</div>
                <h1>Analyzing regulation…</h1>
                <div className="sub">Transforming regulatory text into a structured review package.</div>
              </div>
              <button
                className="theme-toggle"
                onClick={toggleTheme}
                aria-label="Toggle theme"
                title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
              >
                {theme === "dark" ? <SunIcon /> : <MoonIcon />}
              </button>
            </div>
            <AnalysisProgress workspace={workspace} />
          </>
        )}

        {!loading && workspace && isComplete && (
          <>
            <div className="page-head anim">
              <div>
                <div className="crumb">
                  {tab === "audit" ? "Step 04 — Audit & Export" : "Step 03 — Human Review"}
                </div>
                <h1>{workspace.name}</h1>
                <div className="sub">{workspace.status_detail}</div>
              </div>
              <div className="row">
                <a className="btn btn-sm" href={api.exportJsonUrl(workspace.id)}>
                  ⬇ JSON
                </a>
                <a className="btn btn-sm" href={api.exportCsvUrl(workspace.id)}>
                  ⬇ CSV (zip)
                </a>
                <button
                  className="theme-toggle"
                  onClick={toggleTheme}
                  aria-label="Toggle theme"
                  title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
                >
                  {theme === "dark" ? <SunIcon /> : <MoonIcon />}
                </button>
              </div>
            </div>

            <div className="tabs anim d1">
              <button
                className={`tab ${tab === "obligations" ? "active" : ""}`}
                onClick={() => setTab("obligations")}
              >
                Obligations<span className="count">{obligations.length}</span>
              </button>
              <button className={`tab ${tab === "gaps" ? "active" : ""}`} onClick={() => setTab("gaps")}>
                Gap Analysis<span className="count">{gapCount}</span>
              </button>
              <button className={`tab ${tab === "prs" ? "active" : ""}`} onClick={() => setTab("prs")}>
                Policy Pull Requests<span className="count">{openPrs} open</span>
              </button>
              <button className={`tab ${tab === "audit" ? "active" : ""}`} onClick={() => setTab("audit")}>
                Audit Trail<span className="count">{auditEvents.length}</span>
              </button>
            </div>

            {tab === "obligations" && <ObligationsTab obligations={obligations} />}
            {tab === "gaps" && <GapsTab obligations={obligations} />}
            {tab === "prs" && (
              <PullRequestsTab
                pullRequests={pullRequests}
                reviewerName={reviewerName || "Compliance Analyst"}
                onUpdated={(pr) => void onPrUpdated(pr)}
              />
            )}
            {tab === "audit" && <AuditTab trace={trace} events={auditEvents} workspaceName={workspace.name} workspaceId={workspace.id} />}
          </>
        )}
      </main>
    </div>
  );
}
