from __future__ import annotations

import re
from urllib.parse import urlsplit, unquote

from sqlalchemy import select
from pydantic import BaseModel
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.db.session import get_session
from app.domain import Artifact, Fingerprint, Source
from app.repositories.health_state import HealthStateRepository
from app.schemas.health import HealthEvaluateRequest, HealthEvaluateResponse
from app.services.health_state import HealthStateService, UnknownReleaseError


router = APIRouter(prefix="/health", tags=["health"])


@router.post("/evaluate", response_model=HealthEvaluateResponse)
def evaluate_health(
    request: HealthEvaluateRequest,
    session: Session = Depends(get_session),
) -> HealthEvaluateResponse:
    service = HealthStateService(HealthStateRepository(session))
    try:
        return service.evaluate(request)
    except UnknownReleaseError as error:
        raise HTTPException(
            status_code=404,
            detail={
                "code": "unknown_release",
                "message": "One or more installed releases are not present in the registry.",
                "release_ids": [str(item) for item in error.release_ids],
            },
        ) from error


class DownloadOffer(BaseModel):
    installed_release_id: str
    release_id: str
    mod_id: str
    artifact_id: str
    filename: str
    source_url: str
    sha256: str
    version: str


class DownloadOffers(BaseModel):
    patch_version: str
    offers: list[DownloadOffer]


def eligible_asset(artifact: Artifact, source: Source, hashes: set[str]) -> str | None:
    # Metadata from an ingested public creator repository; no private or
    # gated links, tokens, arbitrary hosts, or guessed archive digests.
    repo = source.metadata_json.get("repository_full_name")
    if source.kind != "github_releases" or source.metadata_json.get("private") is not False:
        return None
    if not isinstance(repo, str) or not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", repo):
        return None
    name = artifact.filename or ""
    if not name or len(name.encode("utf-8")) > 240 or not name.lower().endswith((".zip", ".package", ".ts4script")):
        return None
    if any(ch in name for ch in '<>:"/\\|?*') or any(ord(ch) < 32 for ch in name):
        return None
    if not artifact.size_bytes or not 0 < artifact.size_bytes <= 256 * 1024 * 1024:
        return None
    try:
        url = urlsplit(artifact.source_url or "")
        if url.scheme != "https" or url.netloc != "github.com" or url.query or url.fragment:
            return None
        parts = url.path.split("/")
        if len(parts) != 7 or "/".join(parts[1:3]).lower() != repo.lower():
            return None
        if parts[3:5] != ["releases", "download"] or not parts[5] or unquote(parts[6]) != name:
            return None
    except ValueError:
        return None
    if len(hashes) != 1:
        return None
    digest = next(iter(hashes))
    return digest if re.fullmatch(r"[0-9a-f]{64}", digest) else None


@router.post("/downloads", response_model=DownloadOffers)
def recommended_downloads(
    request: HealthEvaluateRequest,
    session: Session = Depends(get_session),
) -> DownloadOffers:
    health = evaluate_health(request, session)
    recommended = {item.update.recommended_release_id for item in health.items
                   if item.update.recommended_release_id and item.update.recommended_version}
    if not recommended:
        return DownloadOffers(patch_version=request.patch_version, offers=[])
    rows = session.execute(
        select(Artifact, Source, Fingerprint.value)
        .join(Source, Artifact.source_id == Source.id)
        .outerjoin(Fingerprint, (Fingerprint.artifact_id == Artifact.id)
                   & (Fingerprint.kind == "sha256") & (Fingerprint.algorithm_version == "sha256-v1"))
        .where(Artifact.release_id.in_(recommended))
        .order_by(Artifact.id)
        .limit(10001)
    ).all()
    if len(rows) > 10000:
        raise HTTPException(status_code=422, detail="download_offer_limit")
    grouped = {}
    for artifact, source, digest in rows:
        record = grouped.setdefault(artifact.id, (artifact, source, set()))
        if digest:
            record[2].add(digest.lower())
    by_release = {}
    for artifact, source, hashes in grouped.values():
        digest = eligible_asset(artifact, source, hashes)
        if digest:
            by_release.setdefault(artifact.release_id, []).append((artifact, digest))
    offers = []
    for item in health.items:
        update = item.update
        for artifact, digest in by_release.get(update.recommended_release_id, []):
            offers.append(DownloadOffer(
                installed_release_id=str(item.release_id), release_id=str(artifact.release_id),
                mod_id=str(item.mod_id), artifact_id=str(artifact.id), filename=artifact.filename,
                source_url=artifact.source_url, sha256=digest, version=update.recommended_version,
            ))
    if len(offers) > 500:
        raise HTTPException(status_code=422, detail="download_offer_limit")
    return DownloadOffers(patch_version=request.patch_version, offers=offers)
