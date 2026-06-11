"""Document parsing helpers: PDF text extraction and responsibility-matrix CSV parsing."""
import csv
import io
from pathlib import Path

from pypdf import PdfReader


def extract_pdf_text(path: str | Path) -> tuple[str, int]:
    """Return (full_text, page_count) for a PDF file."""
    reader = PdfReader(str(path))
    pages = []
    for page in reader.pages:
        try:
            pages.append(page.extract_text() or "")
        except Exception:
            pages.append("")
    return "\n".join(pages).strip(), len(reader.pages)


def validate_pdf(raw: bytes) -> bool:
    return raw[:5] == b"%PDF-"


def parse_responsibility_matrix(path: str | Path) -> list[dict]:
    """Parse a responsibility matrix CSV.

    Expected columns (case/spacing insensitive, flexible): domain, owner,
    and optionally role/team/email. Unknown columns are kept verbatim.
    """
    raw = Path(path).read_bytes()
    text = raw.decode("utf-8-sig", errors="replace")
    reader = csv.DictReader(io.StringIO(text))
    rows = []
    for row in reader:
        clean = {}
        for key, value in row.items():
            if key is None:
                continue
            clean[key.strip().lower().replace(" ", "_")] = (value or "").strip()
        if any(clean.values()):
            rows.append(clean)
    return rows


def validate_matrix_csv(raw: bytes) -> tuple[bool, str]:
    """Validate the CSV parses and has at least a domain-ish and owner-ish column."""
    try:
        text = raw.decode("utf-8-sig", errors="replace")
        reader = csv.reader(io.StringIO(text))
        header = next(reader, None)
    except Exception:
        return False, "File could not be parsed as CSV."
    if not header:
        return False, "CSV file is empty."
    cols = [c.strip().lower() for c in header]
    has_domain = any("domain" in c or "area" in c or "function" in c for c in cols)
    has_owner = any("owner" in c or "responsible" in c or "name" in c for c in cols)
    if not (has_domain and has_owner):
        return False, (
            "Responsibility matrix must contain a domain/area column and an "
            f"owner/responsible column. Found columns: {', '.join(header)}"
        )
    return True, ""


def matrix_to_text(rows: list[dict]) -> str:
    """Render parsed matrix rows as compact text for LLM prompts."""
    if not rows:
        return "(empty matrix)"
    lines = []
    for row in rows:
        lines.append("; ".join(f"{k}: {v}" for k, v in row.items() if v))
    return "\n".join(lines)
