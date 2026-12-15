from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.db.session import get_session
from app.repositories.game_content_manifest import GameContentManifestRepository
from app.schemas.game_content import GameContentManifest
from app.services.game_patch_history import history_coverage, history_gaps, load_history
from app.services.game_content_manifest import (
    GameContentManifestService,
    GameContentManifestUnavailableError,
)


router = APIRouter(prefix="/game-content", tags=["game-content"])


@router.get("/manifest", response_model=GameContentManifest)
def latest_game_content_manifest(
    session: Session = Depends(get_session),
) -> GameContentManifest:
    service = GameContentManifestService(GameContentManifestRepository(session))
    try:
        return service.latest()
    except GameContentManifestUnavailableError as error:
        raise HTTPException(
            status_code=404,
            detail={
                "code": "game_content_manifest_unavailable",
                "message": str(error),
            },
        ) from error


@router.get("/patch-history")
def game_patch_history() -> dict:
    """Descriptive archive, including explicitly unverified historical candidates."""
    return load_history()


@router.get("/patch-history/coverage")
def game_patch_history_coverage() -> dict:
    """Evidence coverage of the numbered archive; not exhaustive publisher certification."""
    return history_coverage()


@router.get("/patch-history/gaps")
def game_patch_history_gaps(year: int | None = Query(default=None, ge=2014, le=2100)) -> dict:
    """Read-only queue of numbered builds still missing publisher evidence."""
    return history_gaps(year=year)
