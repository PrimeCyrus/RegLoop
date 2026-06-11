"use client";

import { useRef, useState } from "react";
import { api, DocumentInfo, Workspace } from "@/lib/api";

const ICONS = {
  regulation: (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6" />
      <path d="M9 13h6M9 17h6" />
    </svg>
  ),
  policy: (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 22s8-3.6 8-10V5l-8-3-8 3v7c0 6.4 8 10 8 10z" />
      <path d="M9 12l2 2 4-4" />
    </svg>
  ),
  matrix: (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  ),
};

const SLOTS: {
  kind: DocumentInfo["kind"];
  title: string;
  hint: string;
  accept: string;
  max: number;
}[] = [
  {
    kind: "regulation",
    title: "Regulatory update",
    hint: "Exactly 1 PDF — the new regulation",
    accept: ".pdf",
    max: 1,
  },
  {
    kind: "policy",
    title: "Internal policies",
    hint: "1 to 3 PDFs — current policies",
    accept: ".pdf",
    max: 3,
  },
  {
    kind: "matrix",
    title: "Responsibility matrix",
    hint: "Exactly 1 CSV — domains & owners",
    accept: ".csv",
    max: 1,
  },
];

function fmtSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function UploadSlot({
  workspace,
  slot,
  busy,
  delay,
  onChanged,
  onError,
}: {
  workspace: Workspace;
  slot: (typeof SLOTS)[number];
  busy: boolean;
  delay: string;
  onChanged: () => void;
  onError: (message: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [drag, setDrag] = useState(false);
  const docs = workspace.documents.filter((d) => d.kind === slot.kind);
  const full = docs.length >= slot.max;

  const upload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    onError("");
    try {
      for (const file of Array.from(files).slice(0, slot.max - docs.length)) {
        await api.uploadDocument(workspace.id, slot.kind, file);
      }
      onChanged();
    } catch (e) {
      onError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const remove = async (docId: number) => {
    onError("");
    try {
      await api.deleteDocument(workspace.id, docId);
      onChanged();
    } catch (e) {
      onError(e instanceof Error ? e.message : "Remove failed");
    }
  };

  return (
    <div className={`card anim ${delay}`} style={{ marginBottom: 0 }}>
      <div className="slot-head">
        <span className="slot-icon">{ICONS[slot.kind]}</span>
        <h3>
          {slot.title}
          <small>{slot.hint}</small>
        </h3>
        <span style={{ flex: 1 }} />
        <span className={`badge badge-plain ${docs.length > 0 ? "badge-green" : "badge-gray"}`}>
          {docs.length}/{slot.max}
        </span>
      </div>
      <div
        className={`dropzone ${full ? "full" : ""} ${drag ? "drag" : ""}`}
        onClick={() => !full && !busy && inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          if (!full) setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          if (!full && !busy) void upload(e.dataTransfer.files);
        }}
      >
        <div className="dz-title">
          {uploading ? "Uploading…" : full ? "Slot complete ✓" : "Click or drop file"}
        </div>
        <div className="dz-hint">{slot.accept.toUpperCase().replace(".", "")} · max 20 MB</div>
        <input
          ref={inputRef}
          type="file"
          accept={slot.accept}
          multiple={slot.max > 1}
          hidden
          onChange={(e) => void upload(e.target.files)}
        />
      </div>
      <ul className="filelist">
        {docs.map((doc) => (
          <li key={doc.id}>
            <span className="grow" title={doc.filename}>
              {doc.filename}
            </span>
            <span className="meta">
              {fmtSize(doc.size_bytes)}
              {doc.page_count > 0 ? ` · ${doc.page_count}pp` : ""}
            </span>
            <button className="btn-danger-ghost" disabled={busy} onClick={() => void remove(doc.id)}>
              Remove
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function UploadWorkspace({
  workspace,
  selectedModel,
  onChanged,
  onStarted,
}: {
  workspace: Workspace;
  selectedModel?: string;
  onChanged: () => void;
  onStarted: () => void;
}) {
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);

  const counts = {
    regulation: workspace.documents.filter((d) => d.kind === "regulation").length,
    policy: workspace.documents.filter((d) => d.kind === "policy").length,
    matrix: workspace.documents.filter((d) => d.kind === "matrix").length,
  };
  const ready = counts.regulation === 1 && counts.policy >= 1 && counts.matrix === 1;

  const start = async () => {
    setStarting(true);
    setError("");
    try {
      await api.startAnalysis(workspace.id, selectedModel);
      onStarted();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not start analysis");
      setStarting(false);
    }
  };

  return (
    <>
      {workspace.status === "failed" && (
        <div className="alert-error anim">
          Previous analysis failed: {workspace.status_detail}. Adjust files if needed and retry.
        </div>
      )}
      {error && <div className="alert-error anim">{error}</div>}
      <div className="grid-3">
        {SLOTS.map((slot, i) => (
          <UploadSlot
            key={slot.kind}
            workspace={workspace}
            slot={slot}
            busy={starting}
            delay={`d${i + 1}`}
            onChanged={onChanged}
            onError={setError}
          />
        ))}
      </div>
      <div className="row anim d4" style={{ marginTop: 20 }}>
        <button className="btn btn-primary" disabled={!ready || starting} onClick={() => void start()}>
          {starting ? "Starting…" : workspace.status === "failed" ? "Retry analysis →" : "Start analysis →"}
        </button>
        {!ready && (
          <span className="muted small">
            Analysis unlocks once all required inputs are present.
          </span>
        )}
      </div>
    </>
  );
}
