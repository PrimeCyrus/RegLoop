from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from . import config
from .database import Base, engine
from .routers import audit_export, results, workspaces

Base.metadata.create_all(bind=engine)

app = FastAPI(
    title="RegLoop AI",
    description="Closed-Loop Regulatory Execution MVP — "
    "Regulatory Document → Obligations → Policy Mapping → Gap Detection → "
    "Policy Pull Requests → Human Review → Audit Export",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(workspaces.router)
app.include_router(results.router)
app.include_router(audit_export.router)


@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "ai_mode": "mock" if config.USE_MOCK_LLM else "openai",
        "model": None if config.USE_MOCK_LLM else config.OPENAI_MODEL,
    }
