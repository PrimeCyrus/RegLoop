# RegLoop AI — Closed-Loop Regulatory Execution MVP

RegLoop turns a new regulation into a structured, human-reviewed compliance package in minutes instead of days:

> **Regulatory Document → Obligation Extraction → Policy Mapping → Gap Detection → Policy Pull Request → Human Review → Audit Export**

A compliance analyst uploads one regulatory update (PDF), 1–3 internal policies (PDF) and a responsibility matrix (CSV). The AI extracts structured obligations, maps them to policy sections, rates coverage and risk, and drafts reviewable "Policy Pull Requests" (before/after amendments with suggested owners). A human approves, rejects, modifies or escalates each PR — nothing is ever auto-accepted — and the full trail is exportable as JSON or CSV for auditors.

## Tech stack

| Layer    | Technology |
|----------|------------|
| Frontend | React 19 + Next.js 15 (App Router, TypeScript) |
| Backend  | Python FastAPI + SQLAlchemy |
| Database | SQLite (local, zero-setup) / PostgreSQL (production, via `DATABASE_URL`) |
| AI       | OpenAI (`gpt-5-nano` via the OpenAI API, structured JSON outputs) with a deterministic **offline mock mode** when no API key is configured |

## Premium UI Features

- **Header-mounted Theme Toggle**: Switch instantly between the regulatory dark mode and an accessible light mode using the toggle button in the top-right header area.
- **Interactive Sidebar Width**: Drag the border between the sidebar and the main content left or right to customize workspace size, matching modern desktop layouts.
- **Spreadsheet-style Column Resizing**: Columns in the Obligations, Gaps, and Audit Trail tables are fully resizable by dragging header edges, handling overflow with clean ellipses and scrolling horizontally if expanded beyond screen bounds.

## Architecture

A standalone diagram is in [`docs/architecture.svg`](docs/architecture.svg); the same flow as Mermaid:

```mermaid
flowchart LR
    subgraph Browser["Frontend — Next.js / React (port 3000)"]
        UP[Upload Workspace]
        PROG[Analysis Progress]
        TABS["Results: Obligations · Gaps · Policy PRs · Audit"]
    end

    subgraph API["Backend — FastAPI (port 8000)"]
        WS["/api/workspaces (uploads, validation)"]
        AN["/analyze (background pipeline)"]
        RES["/obligations · /pull-requests"]
        REV["/pull-requests/{id}/review"]
        AUD["/audit · /trace"]
        EXP["/export/json · /export/csv"]
    end

    subgraph Pipeline["Analysis pipeline (background task)"]
        S1["1 - Obligation extraction"]
        S2["2 - Policy mapping + gap analysis"]
        S3["3 - Policy PR generation"]
    end

    subgraph AI["AI layer"]
        OPENAI["OpenAI API (structured JSON outputs)"]
        MOCK["Mock analyzer (offline fallback)"]
    end

    DB[("SQLite / PostgreSQL\nworkspaces · documents · obligations\nmappings · gaps · pull_requests\nreview_actions · audit_events")]
    FILES[/"Uploaded PDFs + CSV on disk"/]

    UP --> WS --> FILES
    UP --> AN --> S1 --> S2 --> S3
    S1 & S2 & S3 --> OPENAI
    S1 & S2 & S3 -. no API key .-> MOCK
    S1 & S2 & S3 --> DB
    PROG --> WS
    TABS --> RES & REV & AUD & EXP
    REV --> DB
    RES & AUD & EXP --> DB
```

Every stage writes **audit events** (`document_uploaded`, `obligation_extracted`, `gap_assessed`, `pull_request_generated`, `pull_request_approved`, `export_generated`, …) keyed by actor (`human` / `ai` / `system`), giving end-to-end traceability from regulatory source to final decision.

## Repository layout

```
backend/            FastAPI app
  app/
    main.py         App factory, CORS, routers
    config.py       Env config (DATABASE_URL, OPENAI_API_KEY, …)
    models.py       SQLAlchemy models
    routers/        workspaces (FR-1), results+review (FR-2..6), audit+export (FR-7..8)
    services/
      llm.py        OpenAIAnalyzer + MockAnalyzer (3 pipeline stages)
      pipeline.py   Background orchestration with audit logging
      documents.py  PDF text extraction, matrix CSV parsing/validation
      export.py     JSON package + CSV zip builders
frontend/           Next.js app (upload workspace, progress, result tabs, review UI)
sample_data/        Sample regulation/policy PDFs + responsibility matrix (+ generator)
scripts/            verify_e2e.py — API smoke test of the whole workflow
docs/               DEMO_SCRIPT.md (3–5 min demo walkthrough) + architecture.svg
```

## Setup

Prerequisites: **Python 3.11+** and **Node.js 18+**.

### 1. Backend

```powershell
cd backend
python -m venv .venv
.venv\Scripts\Activate.ps1
```

Skip `python -m venv .venv` if `backend\.venv` already exists. In cmd use
`.venv\Scripts\activate.bat`, on Linux/macOS `source .venv/bin/activate`.
(Don't paste trailing `#`-comments into cmd — it treats them as arguments.)

```powershell
pip install -r requirements.txt
copy .env.example .env          # optional — only needed to set an API key
uvicorn app.main:app --port 8000
```

> Tip: activation is optional — you can always run the server without it:
> `.venv\Scripts\python.exe -m uvicorn app.main:app --port 8000`
>
> If `python -m venv` hangs on the pip-bootstrap step (common with Conda
> Pythons + antivirus scanning), press Ctrl+C and run
> `python -m venv --clear .venv` once more, or create it from a non-Conda
> Python installation.

The API is now at `http://localhost:8000` (interactive docs at `/docs`).

**AI mode** — set `OPENAI_API_KEY` in `backend/.env` to analyze with OpenAI
(`gpt-5-nano` by default, configurable via `OPENAI_MODEL`). Without a
key the app automatically runs in **mock mode**: a deterministic heuristic
analyzer that exercises the entire workflow offline (clearly labeled in the UI).

**Database** — SQLite (`backend/regloop.db`) is created automatically. For
PostgreSQL, install `psycopg2-binary` and set
`DATABASE_URL=postgresql+psycopg2://user:pass@host:5432/regloop`.

### 2. Frontend

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000`. (If the backend runs elsewhere, set
`NEXT_PUBLIC_API_URL` accordingly.)

### 3. Sample data

Ready-made inputs are in [`sample_data/`](sample_data):

- `regulation_fincrime_2026.pdf` — a fictional *Financial Crime Prevention (Amendment) Regulation 2026* (new CDD thresholds, 24-hour SAR deadline, 10-year retention, training and governance duties)
- `policy_aml_kyc.pdf` — internal AML/KYC policy that covers some obligations, lags on others (25% vs 10% beneficial-owner threshold, 72-hour vs 24-hour SAR deadline)
- `policy_data_retention.pdf` — internal retention policy (5-year vs required 10-year retention)
- `responsibility_matrix.csv` — compliance domains → owners

Regenerate or tweak them with `python sample_data/generate_samples.py`.

## Using the app (the workflow)

1. **Upload (FR-1)** — drop the regulation PDF, 1–3 policy PDFs and the matrix CSV into their slots. Files are validated (type, content, limits) and can be removed/replaced. *Start analysis* unlocks only when all required inputs are present.
2. **Obligation extraction (FR-2)** — structured obligations with statement, source citation, confidence score and suggested compliance domain.
3. **Policy mapping (FR-3)** — semantic mapping of each obligation to policy sections, with verbatim excerpts and mapping confidence.
4. **Gap analysis (FR-4)** — each obligation rated *Fully / Partially / Not covered* with reasoning, a High/Medium/Low risk rating and citations.
5. **Policy Pull Requests (FR-5)** — for every gap: gap description, proposed amendment, regulatory citation, suggested owner (from the matrix), risk, confidence and a before/after diff.
6. **Human review (FR-6)** — Approve / Reject / Modify (edit the amendment text) / Escalate, with optional comments. Status and reviewer actions are persisted.
7. **Audit memory (FR-7)** — the *Audit Trail* tab shows the end-to-end traceability table (source → obligation → mapping → gap → amendment → decision → owner → timestamp) plus the full event log.
8. **Export (FR-8)** — one-click **JSON** (single package) or **CSV** (zip with obligations, mappings, gaps, PRs, review decisions and audit trail).

## Verification

With the backend running, exercise the entire workflow from the command line:

```powershell
backend\.venv\Scripts\python scripts\verify_e2e.py
```

This uploads the sample files, runs the analysis, performs approve/modify/escalate review actions, and checks the audit trail and both export formats.

## Demo video

A 3–5 minute walkthrough script (scene-by-scene, using the sample data) is in
[`docs/DEMO_SCRIPT.md`](docs/DEMO_SCRIPT.md).

## Notes & limitations (prototype scope)

- Single-user by design — no authentication (per challenge requirements).
- Scanned/image-only PDFs are not OCR'd; PDFs must contain extractable text.
- Mock mode demonstrates the workflow but is keyword-based; AI mode (with an OpenAI API key) produces materially better extraction, semantic mapping and amendment drafting.
- Approving a Policy PR records the decision; it does not rewrite the original PDF (by design — humans adopt amendments through their document-management process).
