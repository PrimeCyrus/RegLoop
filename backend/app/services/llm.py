"""AI layer.

Two interchangeable analyzers:

- ``OpenAIAnalyzer`` — calls the OpenAI API (OpenAI SDK) with structured
  outputs (JSON schema enforced server-side), used when OPENAI_API_KEY is set.
- ``MockAnalyzer`` — deterministic heuristic fallback so the whole workflow can
  be demoed offline without an API key (REGLOOP_MOCK_LLM=1 or no key).

Both expose the same three pipeline stages:
  1. extract_obligations(regulation_text, regulation_name)
  2. map_and_assess(obligations, policies)
  3. generate_prs(gap_items, policies, matrix_rows)
"""
from __future__ import annotations

import json
import re

from .. import config

COVERAGE_VALUES = ["fully_covered", "partially_covered", "not_covered"]
RISK_VALUES = ["high", "medium", "low"]


# ---------------------------------------------------------------------------
# Claude analyzer
# ---------------------------------------------------------------------------

OBLIGATION_SCHEMA = {
    "type": "object",
    "properties": {
        "obligations": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "statement": {"type": "string"},
                    "citation": {"type": "string"},
                    "confidence": {"type": "number"},
                    "domain": {"type": "string"},
                },
                "required": ["statement", "citation", "confidence", "domain"],
                "additionalProperties": False,
            },
        }
    },
    "required": ["obligations"],
    "additionalProperties": False,
}

MAPPING_SCHEMA = {
    "type": "object",
    "properties": {
        "assessments": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "obligation_id": {"type": "integer"},
                    "mappings": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {
                                "policy_id": {"type": "integer"},
                                "section": {"type": "string"},
                                "excerpt": {"type": "string"},
                                "confidence": {"type": "number"},
                            },
                            "required": ["policy_id", "section", "excerpt", "confidence"],
                            "additionalProperties": False,
                        },
                    },
                    "coverage_status": {"type": "string", "enum": COVERAGE_VALUES},
                    "gap_reasoning": {"type": "string"},
                    "risk": {"type": "string", "enum": RISK_VALUES},
                    "citation": {"type": "string"},
                },
                "required": [
                    "obligation_id",
                    "mappings",
                    "coverage_status",
                    "gap_reasoning",
                    "risk",
                    "citation",
                ],
                "additionalProperties": False,
            },
        }
    },
    "required": ["assessments"],
    "additionalProperties": False,
}

PR_SCHEMA = {
    "type": "object",
    "properties": {
        "pull_requests": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "obligation_id": {"type": "integer"},
                    "target_policy_id": {"type": "integer"},
                    "title": {"type": "string"},
                    "gap_description": {"type": "string"},
                    "proposed_amendment": {"type": "string"},
                    "before_text": {"type": "string"},
                    "after_text": {"type": "string"},
                    "regulatory_citation": {"type": "string"},
                    "suggested_owner": {"type": "string"},
                    "risk": {"type": "string", "enum": RISK_VALUES},
                    "confidence": {"type": "number"},
                },
                "required": [
                    "obligation_id",
                    "target_policy_id",
                    "title",
                    "gap_description",
                    "proposed_amendment",
                    "before_text",
                    "after_text",
                    "regulatory_citation",
                    "suggested_owner",
                    "risk",
                    "confidence",
                ],
                "additionalProperties": False,
            },
        }
    },
    "required": ["pull_requests"],
    "additionalProperties": False,
}


class OpenAIAnalyzer:
    mode = "openai"

    def __init__(self, model: str | None = None) -> None:
        import openai

        self.client = openai.OpenAI(api_key=config.OPENAI_API_KEY)
        self.model = model or config.OPENAI_MODEL

    def _complete_json(self, system: str, user: str, schema: dict) -> dict:
        response = self.client.chat.completions.create(
            model=self.model,
            messages=[
                {"role": "system", "content": system},
                {"role": "user", "content": user}
            ],
            response_format={
                "type": "json_schema",
                "json_schema": {
                    "name": "structured_response",
                    "strict": True,
                    "schema": schema
                }
            }
        )
        return json.loads(response.choices[0].message.content)

    # -- Stage 1 ------------------------------------------------------------
    def extract_obligations(self, regulation_text: str, regulation_name: str) -> list[dict]:
        system = (
            "You are a senior regulatory compliance analyst at a financial institution. "
            "You extract discrete, actionable regulatory obligations from regulatory texts. "
            "An obligation is a specific requirement the institution must satisfy (look for "
            "'must', 'shall', 'is required to', deadlines, thresholds, prohibitions). "
            "Do not summarize; extract each distinct obligation as its own item. "
            "Citations must reference the section/article of the source document. "
            "Confidence is a number between 0 and 1 reflecting how clearly the text states "
            "the obligation. Domain is a short compliance domain label such as "
            "'AML/KYC', 'Transaction Monitoring', 'Reporting', 'Data Retention', "
            "'Governance', 'Sanctions', 'Consumer Protection', 'Training'."
        )
        user = (
            f"Regulatory document: {regulation_name}\n\n"
            f"<regulation>\n{regulation_text[: config.MAX_DOC_CHARS]}\n</regulation>\n\n"
            "Extract every distinct regulatory obligation imposed on the institution."
        )
        return self._complete_json(system, user, OBLIGATION_SCHEMA)["obligations"]

    # -- Stage 2 ------------------------------------------------------------
    def map_and_assess(self, obligations: list[dict], policies: list[dict]) -> list[dict]:
        system = (
            "You are a senior regulatory compliance analyst. For each regulatory obligation, "
            "find the internal policy sections that address it (semantic matching, not just "
            "keywords), then judge coverage:\n"
            "- fully_covered: the policy clearly satisfies the obligation\n"
            "- partially_covered: the policy addresses the topic but misses specifics "
            "(thresholds, deadlines, scope, required procedures)\n"
            "- not_covered: no policy meaningfully addresses the obligation\n"
            "For each obligation return the relevant policy excerpts verbatim (short, "
            "<=60 words each) with a section reference and a 0-1 mapping confidence. "
            "If nothing is relevant, return an empty mappings array. "
            "gap_reasoning must explain precisely WHY coverage is or is not sufficient. "
            "Risk rating reflects regulatory exposure if the gap is left unaddressed "
            "(high = sanctions/reporting/financial-crime exposure or hard deadlines; "
            "low = administrative). citation is the regulation section the assessment "
            "is based on."
        )
        policies_block = "\n\n".join(
            f"<policy id=\"{p['id']}\" name=\"{p['name']}\">\n"
            f"{p['text'][: config.MAX_DOC_CHARS // max(len(policies), 1)]}\n</policy>"
            for p in policies
        )
        obligations_block = json.dumps(
            [
                {
                    "obligation_id": o["id"],
                    "statement": o["statement"],
                    "citation": o["citation"],
                    "domain": o["domain"],
                }
                for o in obligations
            ],
            indent=2,
        )
        user = (
            f"Internal policies:\n{policies_block}\n\n"
            f"Regulatory obligations to assess:\n{obligations_block}\n\n"
            "Assess every obligation listed above against the internal policies. "
            "Return one assessment per obligation_id."
        )
        return self._complete_json(system, user, MAPPING_SCHEMA)["assessments"]

    # -- Stage 3 ------------------------------------------------------------
    def generate_prs(
        self, gap_items: list[dict], policies: list[dict], matrix_text: str
    ) -> list[dict]:
        system = (
            "You are drafting Policy Pull Requests: reviewable policy amendments that close "
            "regulatory gaps, modeled on software pull requests. For each gap:\n"
            "- Pick the most appropriate target policy (target_policy_id).\n"
            "- before_text: the current policy wording most relevant to the gap, verbatim "
            "(or empty string if the policy is silent).\n"
            "- after_text: the full revised wording as it should appear in the policy.\n"
            "- proposed_amendment: a concise summary of the change for reviewers.\n"
            "- suggested_owner: pick the best-matching owner from the responsibility matrix "
            "by compliance domain (use the owner's name as written in the matrix).\n"
            "- regulatory_citation: the regulation section driving the change.\n"
            "- confidence: 0-1, how confident you are the amendment fully closes the gap.\n"
            "Write amendments in formal policy language, specific enough to be adopted "
            "verbatim (include thresholds, deadlines, and responsibilities from the "
            "regulation)."
        )
        policies_block = "\n\n".join(
            f"<policy id=\"{p['id']}\" name=\"{p['name']}\">\n"
            f"{p['text'][: config.MAX_DOC_CHARS // max(len(policies), 1)]}\n</policy>"
            for p in policies
        )
        gaps_block = json.dumps(gap_items, indent=2)
        user = (
            f"Internal policies:\n{policies_block}\n\n"
            f"Responsibility matrix:\n{matrix_text}\n\n"
            f"Gaps requiring policy amendments:\n{gaps_block}\n\n"
            "Generate one Policy Pull Request per gap (per obligation_id)."
        )
        return self._complete_json(system, user, PR_SCHEMA)["pull_requests"]


# ---------------------------------------------------------------------------
# Mock analyzer (offline fallback)
# ---------------------------------------------------------------------------

_OBLIGATION_TRIGGERS = re.compile(
    r"\b(must|shall|is required to|are required to|no later than|prohibited|"
    r"obliged to|at a minimum|within \d+)\b",
    re.IGNORECASE,
)
_SECTION_RE = re.compile(r"((?:Section|Article|§)\s*[\dA-Z]+(?:\.\d+)*)", re.IGNORECASE)
_DOMAIN_KEYWORDS = {
    "AML/KYC": ["customer due diligence", "kyc", "know your customer", "beneficial owner", "identity"],
    "Transaction Monitoring": ["transaction monitoring", "suspicious", "alert", "screening", "threshold"],
    "Reporting": ["report", "notify", "submission", "filing", "regulator"],
    "Data Retention": ["retain", "retention", "record", "archive", "store"],
    "Sanctions": ["sanction", "embargo", "designated person", "watchlist"],
    "Training": ["training", "awareness", "competence"],
    "Governance": ["board", "senior management", "officer", "accountability", "oversight"],
}
_STOPWORDS = frozenset(
    "the a an and or of to in for on with by at from as is are be been was were that this "
    "those these it its shall must may will would should can could not no any all each "
    "such other than within into under over their there where when which who whom whose "
    "have has had do does did including include included".split()
)


def _keywords(text: str) -> set[str]:
    return {
        w
        for w in re.findall(r"[a-zA-Z]{3,}", text.lower())
        if w not in _STOPWORDS
    }


def _guess_domain(text: str) -> str:
    low = text.lower()
    best, best_hits = "General Compliance", 0
    for domain, words in _DOMAIN_KEYWORDS.items():
        hits = sum(1 for w in words if w in low)
        if hits > best_hits:
            best, best_hits = domain, hits
    return best


def _split_sentences(text: str) -> list[str]:
    cleaned = re.sub(r"\s+", " ", text)
    return [s.strip() for s in re.split(r"(?<=[.;])\s+", cleaned) if len(s.strip()) > 40]


class MockAnalyzer:
    """Deterministic heuristic analyzer used when no OpenAI API key is configured."""

    mode = "mock"

    def extract_obligations(self, regulation_text: str, regulation_name: str) -> list[dict]:
        obligations = []
        current_section = ""
        # Track section headers line-by-line so citations are roughly right.
        sentences = []
        for line in regulation_text.splitlines():
            match = _SECTION_RE.search(line)
            if match:
                current_section = match.group(1)
            for sentence in _split_sentences(line):
                sentences.append((current_section, sentence))
        for section, sentence in sentences:
            match = _OBLIGATION_TRIGGERS.search(sentence)
            if not match:
                continue
            strong = match.group(0).lower() in ("must", "shall", "no later than", "prohibited")
            obligations.append(
                {
                    "statement": sentence,
                    "citation": f"{regulation_name}, {section}" if section else regulation_name,
                    "confidence": round(0.9 if strong else 0.7, 2),
                    "domain": _guess_domain(sentence),
                }
            )
            if len(obligations) >= 25:
                break
        return obligations

    def map_and_assess(self, obligations: list[dict], policies: list[dict]) -> list[dict]:
        # Pre-split each policy into paragraph chunks with rough section labels.
        chunks = []
        for policy in policies:
            section = ""
            for para in re.split(r"\n\s*\n", policy["text"]):
                para = para.strip()
                if not para:
                    continue
                match = _SECTION_RE.search(para.splitlines()[0])
                if match:
                    section = match.group(1)
                chunks.append(
                    {
                        "policy_id": policy["id"],
                        "policy_name": policy["name"],
                        "section": section or "(unsectioned)",
                        "text": para,
                        "keywords": _keywords(para),
                    }
                )
        assessments = []
        for obligation in obligations:
            ob_keywords = _keywords(obligation["statement"])
            scored = []
            for chunk in chunks:
                if not ob_keywords:
                    continue
                overlap = len(ob_keywords & chunk["keywords"])
                score = overlap / max(len(ob_keywords), 1)
                if overlap >= 2:
                    scored.append((score, overlap, chunk))
            scored.sort(key=lambda t: (-t[0], -t[1]))
            top = scored[:2]
            mappings = [
                {
                    "policy_id": chunk["policy_id"],
                    "section": f"{chunk['policy_name']} — {chunk['section']}",
                    "excerpt": chunk["text"][:400],
                    "confidence": round(min(0.95, 0.35 + score), 2),
                }
                for score, _, chunk in top
            ]
            best_score = top[0][0] if top else 0.0
            if best_score >= 0.45:
                status = "fully_covered"
                reasoning = (
                    "The matched policy section addresses the same subject matter and "
                    "obligations terms with strong overlap; no material gap detected by "
                    "heuristic matching."
                )
            elif best_score >= 0.18:
                status = "partially_covered"
                reasoning = (
                    "A related policy section exists but does not clearly cover all "
                    "specifics of the obligation (e.g. thresholds, deadlines, or scope). "
                    "Manual review recommended."
                )
            else:
                status = "not_covered"
                reasoning = (
                    "No internal policy section was found with meaningful overlap with "
                    "this obligation. A new policy provision is likely required."
                )
            low = obligation["statement"].lower()
            if status == "fully_covered":
                risk = "low"
            elif any(w in low for w in ("sanction", "report", "suspicious", "no later than", "within")):
                risk = "high"
            elif status == "not_covered":
                risk = "high"
            else:
                risk = "medium"
            assessments.append(
                {
                    "obligation_id": obligation["id"],
                    "mappings": mappings,
                    "coverage_status": status,
                    "gap_reasoning": reasoning,
                    "risk": risk,
                    "citation": obligation["citation"],
                }
            )
        return assessments

    def generate_prs(
        self, gap_items: list[dict], policies: list[dict], matrix_text: str
    ) -> list[dict]:
        # Parse owners back out of the matrix text ("domain: X; owner: Y; ...").
        owners: list[tuple[str, str]] = []
        for line in matrix_text.splitlines():
            fields = dict(
                (kv.split(":", 1)[0].strip().lower(), kv.split(":", 1)[1].strip())
                for kv in line.split(";")
                if ":" in kv
            )
            domain = next((v for k, v in fields.items() if "domain" in k or "area" in k), "")
            owner = next((v for k, v in fields.items() if "owner" in k or "responsible" in k), "")
            if owner:
                owners.append((domain, owner))

        def pick_owner(domain: str) -> str:
            dl = domain.lower()
            for matrix_domain, owner in owners:
                md = matrix_domain.lower()
                if md and (md in dl or dl in md or _keywords(md) & _keywords(dl)):
                    return owner
            return owners[0][1] if owners else "Head of Compliance"

        prs = []
        for gap in gap_items:
            target_policy_id = gap["mappings"][0]["policy_id"] if gap.get("mappings") else (
                policies[0]["id"] if policies else 0
            )
            before = gap["mappings"][0]["excerpt"] if gap.get("mappings") else ""
            amendment = (
                f"Amend the policy to explicitly address the following regulatory "
                f"obligation ({gap['citation']}): {gap['statement']}"
            )
            after = (
                (before + "\n\n" if before else "")
                + f"[NEW PROVISION — {gap['citation']}] The institution "
                + gap["statement"][0].lower()
                + gap["statement"][1:]
            )
            prs.append(
                {
                    "obligation_id": gap["obligation_id"],
                    "target_policy_id": target_policy_id,
                    "title": f"Close {gap['risk']}-risk gap: {gap['statement'][:80]}…",
                    "gap_description": gap["gap_reasoning"],
                    "proposed_amendment": amendment,
                    "before_text": before,
                    "after_text": after,
                    "regulatory_citation": gap["citation"],
                    "suggested_owner": pick_owner(gap.get("domain", "")),
                    "risk": gap["risk"],
                    "confidence": 0.6,
                }
            )
        return prs


def get_analyzer(model: str | None = None):
    if config.USE_MOCK_LLM:
        return MockAnalyzer()
    return OpenAIAnalyzer(model)
