export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export interface DocumentInfo {
  id: number;
  kind: "regulation" | "policy" | "matrix";
  filename: string;
  size_bytes: number;
  page_count: number;
  uploaded_at: string;
}

export interface Workspace {
  id: number;
  name: string;
  status: "draft" | "extracting" | "mapping" | "generating_prs" | "complete" | "failed";
  status_detail: string;
  llm_mode: string;
  created_at: string;
  analyzed_at: string | null;
  documents: DocumentInfo[];
}

export interface PolicyMapping {
  id: number;
  document_id: number | null;
  policy_name: string;
  section: string;
  excerpt: string;
  confidence: number;
}

export interface Gap {
  id: number;
  coverage_status: "fully_covered" | "partially_covered" | "not_covered";
  reasoning: string;
  risk: "high" | "medium" | "low" | "";
  citation: string;
}

export interface Obligation {
  id: number;
  statement: string;
  citation: string;
  confidence: number;
  domain: string;
  mappings: PolicyMapping[];
  gap: Gap | null;
}

export interface ReviewAction {
  id: number;
  action: string;
  comment: string;
  modified_amendment: string;
  reviewer: string;
  created_at: string;
}

export interface PullRequest {
  id: number;
  obligation_id: number;
  target_document_id: number | null;
  target_policy_name: string;
  title: string;
  gap_description: string;
  proposed_amendment: string;
  before_text: string;
  after_text: string;
  regulatory_citation: string;
  suggested_owner: string;
  risk: "high" | "medium" | "low" | "";
  confidence: number;
  status: "open" | "approved" | "rejected" | "modified" | "escalated";
  created_at: string;
  review_actions: ReviewAction[];
}

export interface AuditEvent {
  id: number;
  event_type: string;
  entity_type: string;
  entity_id: number | null;
  actor: string;
  detail: string;
  created_at: string;
}

export interface TraceRow {
  obligation_id: number;
  regulatory_source: string;
  obligation: string;
  citation: string;
  policy_mapping: string;
  coverage_status: string;
  risk: string;
  proposed_amendment: string;
  review_decision: string;
  responsible_owner: string;
  last_updated: string | null;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, init);
  if (!res.ok) {
    let detail = `${res.status} ${res.statusText}`;
    try {
      const body = await res.json();
      if (body?.detail) detail = body.detail;
    } catch {
      /* keep default detail */
    }
    throw new Error(detail);
  }
  return res.json();
}

export const api = {
  health: () => request<{ status: string; ai_mode: string; model: string | null }>("/api/health"),
  listWorkspaces: () => request<Workspace[]>("/api/workspaces"),
  createWorkspace: (name: string) =>
    request<Workspace>("/api/workspaces", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    }),
  getWorkspace: (id: number) => request<Workspace>(`/api/workspaces/${id}`),
  deleteWorkspace: (id: number) =>
    request<{ ok: boolean }>(`/api/workspaces/${id}`, { method: "DELETE" }),
  renameWorkspace: (id: number, name: string) =>
    request<Workspace>(`/api/workspaces/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    }),
  uploadDocument: (workspaceId: number, kind: string, file: File) => {
    const form = new FormData();
    form.append("kind", kind);
    form.append("file", file);
    return request<DocumentInfo>(`/api/workspaces/${workspaceId}/documents`, {
      method: "POST",
      body: form,
    });
  },
  deleteDocument: (workspaceId: number, documentId: number) =>
    request<{ ok: boolean }>(`/api/workspaces/${workspaceId}/documents/${documentId}`, {
      method: "DELETE",
    }),
  startAnalysis: (workspaceId: number, model?: string) =>
    request<Workspace>(`/api/workspaces/${workspaceId}/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model }),
    }),
  listObligations: (workspaceId: number) =>
    request<Obligation[]>(`/api/workspaces/${workspaceId}/obligations`),
  listPullRequests: (workspaceId: number) =>
    request<PullRequest[]>(`/api/workspaces/${workspaceId}/pull-requests`),
  reviewPullRequest: (
    prId: number,
    payload: { action: string; comment?: string; modified_amendment?: string; reviewer?: string }
  ) =>
    request<PullRequest>(`/api/pull-requests/${prId}/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  auditTrail: (workspaceId: number) =>
    request<AuditEvent[]>(`/api/workspaces/${workspaceId}/audit`),
  trace: (workspaceId: number) => request<TraceRow[]>(`/api/workspaces/${workspaceId}/trace`),
  exportJsonUrl: (workspaceId: number) => `${API_BASE}/api/workspaces/${workspaceId}/export/json`,
  exportCsvUrl: (workspaceId: number) => `${API_BASE}/api/workspaces/${workspaceId}/export/csv`,
};

export function pct(value: number): string {
  return `${Math.round(value * 100)}%`;
}

export function fmtDate(value: string | null): string {
  if (!value) return "—";
  let dateStr = value.replace(" ", "T");
  const hasTimezone =
    dateStr.includes("Z") ||
    dateStr.includes("+") ||
    (dateStr.includes("T") && dateStr.split("T")[1].includes("-"));
  if (!hasTimezone) {
    dateStr += "Z";
  }
  return new Date(dateStr).toLocaleString();
}
