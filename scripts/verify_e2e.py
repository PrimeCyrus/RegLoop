"""End-to-end smoke test for the RegLoop backend (run with the backend venv).

Starts nothing itself — expects the API on http://localhost:8000. Uploads the
sample files, runs the analysis, reviews one PR with each action type, and
exercises the audit + export endpoints.
"""
import io
import json
import sys
import time
import urllib.request
import zipfile
from pathlib import Path

BASE = "http://localhost:8000"
SAMPLES = Path(__file__).resolve().parent.parent / "sample_data"


def call(method: str, path: str, payload: dict | None = None) -> dict | list:
    req = urllib.request.Request(BASE + path, method=method)
    data = None
    if payload is not None:
        req.add_header("Content-Type", "application/json")
        data = json.dumps(payload).encode()
    with urllib.request.urlopen(req, data=data) as res:
        return json.loads(res.read())


def upload(workspace_id: int, kind: str, filepath: Path) -> dict:
    boundary = "----regloopboundary"
    body = io.BytesIO()
    body.write(f"--{boundary}\r\nContent-Disposition: form-data; name=\"kind\"\r\n\r\n{kind}\r\n".encode())
    body.write(
        f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; "
        f"filename=\"{filepath.name}\"\r\nContent-Type: application/octet-stream\r\n\r\n".encode()
    )
    body.write(filepath.read_bytes())
    body.write(f"\r\n--{boundary}--\r\n".encode())
    req = urllib.request.Request(
        f"{BASE}/api/workspaces/{workspace_id}/documents",
        data=body.getvalue(),
        method="POST",
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
    )
    with urllib.request.urlopen(req) as res:
        return json.loads(res.read())


def main() -> None:
    health = call("GET", "/api/health")
    print("health:", health)

    ws = call("POST", "/api/workspaces", {"name": "E2E Smoke Test"})
    wid = ws["id"]
    print("workspace:", wid)

    upload(wid, "regulation", SAMPLES / "regulation_fincrime_2026.pdf")
    upload(wid, "policy", SAMPLES / "policy_aml_kyc.pdf")
    upload(wid, "policy", SAMPLES / "policy_data_retention.pdf")
    upload(wid, "matrix", SAMPLES / "responsibility_matrix.csv")
    ws = call("GET", f"/api/workspaces/{wid}")
    assert len(ws["documents"]) == 4, ws["documents"]
    print("uploaded 4 documents")

    call("POST", f"/api/workspaces/{wid}/analyze")
    for _ in range(120):
        ws = call("GET", f"/api/workspaces/{wid}")
        if ws["status"] in ("complete", "failed"):
            break
        time.sleep(1)
    print("final status:", ws["status"], "-", ws["status_detail"])
    assert ws["status"] == "complete", ws["status_detail"]

    obligations = call("GET", f"/api/workspaces/{wid}/obligations")
    print(f"obligations: {len(obligations)}")
    assert len(obligations) >= 3
    assert all(o["gap"] is not None for o in obligations), "every obligation needs a gap assessment"
    assert any(o["mappings"] for o in obligations), "expected at least one policy mapping"
    statuses = {o["gap"]["coverage_status"] for o in obligations}
    print("coverage statuses seen:", statuses)

    prs = call("GET", f"/api/workspaces/{wid}/pull-requests")
    print(f"pull requests: {len(prs)}")
    assert len(prs) >= 1
    pr0 = prs[0]
    assert pr0["suggested_owner"], "PR must carry a suggested owner"

    # Review actions
    updated = call("POST", f"/api/pull-requests/{pr0['id']}/review",
                   {"action": "approve", "comment": "Looks right."})
    assert updated["status"] == "approved"
    if len(prs) > 1:
        updated = call("POST", f"/api/pull-requests/{prs[1]['id']}/review",
                       {"action": "modify", "comment": "Tightened wording.",
                        "modified_amendment": "Revised amendment text from reviewer."})
        assert updated["status"] == "modified"
        assert updated["proposed_amendment"] == "Revised amendment text from reviewer."
    if len(prs) > 2:
        updated = call("POST", f"/api/pull-requests/{prs[2]['id']}/review",
                       {"action": "escalate", "comment": "Needs legal sign-off."})
        assert updated["status"] == "escalated"
    print("review actions OK")

    trace = call("GET", f"/api/workspaces/{wid}/trace")
    assert len(trace) == len(obligations)
    assert any("approved" in row["review_decision"] for row in trace)
    audit = call("GET", f"/api/workspaces/{wid}/audit")
    event_types = {e["event_type"] for e in audit}
    for expected in ("workspace_created", "document_uploaded", "analysis_started",
                     "obligation_extracted", "gap_assessed", "pull_request_generated",
                     "pull_request_approved", "analysis_completed"):
        assert expected in event_types, f"missing audit event {expected}: {event_types}"
    print(f"audit events: {len(audit)} — all expected types present")

    with urllib.request.urlopen(f"{BASE}/api/workspaces/{wid}/export/json") as res:
        package = json.loads(res.read())
    assert package["obligations"] and package["pull_requests"] and package["audit_trail"]
    print("JSON export OK")

    with urllib.request.urlopen(f"{BASE}/api/workspaces/{wid}/export/csv") as res:
        zf = zipfile.ZipFile(io.BytesIO(res.read()))
    names = set(zf.namelist())
    assert {"obligations.csv", "policy_mappings.csv", "gap_analysis.csv",
            "pull_requests.csv", "review_decisions.csv", "audit_trail.csv"} <= names
    print("CSV export OK:", sorted(names))

    print("\nALL E2E CHECKS PASSED")


if __name__ == "__main__":
    try:
        main()
    except AssertionError as exc:
        print("E2E FAILURE:", exc)
        sys.exit(1)
