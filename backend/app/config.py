import os
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

DATABASE_URL = os.getenv("DATABASE_URL", f"sqlite:///{(BASE_DIR / 'regloop.db').as_posix()}")

UPLOAD_DIR = Path(os.getenv("UPLOAD_DIR", str(BASE_DIR / "uploads")))
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "").strip()
OPENAI_MODEL = os.getenv("OPENAI_MODEL", "gpt-5-nano")

USE_MOCK_LLM = (
    os.getenv("REGLOOP_MOCK_LLM", "").strip().lower() in ("1", "true", "yes")
    or not OPENAI_API_KEY
)

MAX_DOC_CHARS = int(os.getenv("MAX_DOC_CHARS", "80000"))

MAX_UPLOAD_BYTES = 20 * 1024 * 1024  # 20 MB per file
