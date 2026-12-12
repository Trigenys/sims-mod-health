from __future__ import annotations

from fastapi import FastAPI
from fastapi.responses import JSONResponse
from sqlalchemy import func, select, text
from sqlalchemy.exc import SQLAlchemyError

from app.db.session import engine
from app.domain import Artifact, CompatibilityReport, Fingerprint, Mod, ModRelease
from fastapi.exceptions import RequestValidationError

from app.api.errors import validation_error_handler
from app.api.v1.router import router as v1_router
from app.config import get_settings


settings = get_settings()
app = FastAPI(title=settings.api_title, version=settings.api_version)
app.add_exception_handler(RequestValidationError, validation_error_handler)
app.include_router(v1_router)


@app.get("/health", tags=["system"])
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/ready", tags=["system"])
def ready() -> JSONResponse:
    """Database and schema readiness, not proof of catalog completeness."""
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
            # Verify core catalog tables are actually queryable.
            for model in (Mod, ModRelease, Artifact, Fingerprint, CompatibilityReport):
                connection.execute(select(model.id).limit(1))
    except SQLAlchemyError:
        return JSONResponse(status_code=503, content={"status": "unavailable"})
    return JSONResponse(content={"status": "ready"})


@app.get("/catalog/status", tags=["system"])
def catalog_status() -> JSONResponse:
    """Expose observed counts and timestamps, never imply full source coverage."""
    try:
        with engine.connect() as connection:
            counts = {
                name: connection.scalar(select(func.count()).select_from(model))
                for name, model in (
                    ("mods", Mod),
                    ("releases", ModRelease),
                    ("artifacts", Artifact),
                    ("fingerprints", Fingerprint),
                    ("compatibility_reports", CompatibilityReport),
                )
            }
            release_seen = connection.scalar(select(func.max(ModRelease.retrieved_at)))
            evidence_seen = connection.scalar(select(func.max(CompatibilityReport.retrieved_at)))
    except SQLAlchemyError:
        return JSONResponse(status_code=503, content={"status": "unavailable"})
    return JSONResponse(content={
        "status": "populated" if counts["releases"] and counts["fingerprints"] else "incomplete",
        "counts": counts,
        "latest_release_retrieved_at": release_seen.isoformat() if release_seen else None,
        "latest_evidence_retrieved_at": evidence_seen.isoformat() if evidence_seen else None,
        "coverage": "unknown",
    })
