"""Read-only, versioned patch history; never a compatibility report."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from app.domain import GamePatch, Source
from sqlalchemy import select
from sqlalchemy.orm import Session


def load_history() -> dict[str, Any]:
    path = Path(__file__).resolve().parents[1] / "data" / "game_patch_history.json"
    return json.loads(path.read_text(encoding="utf-8"))


def import_official_builds(session: Session) -> dict[str, int]:
    """Append exact publisher builds to existing GamePatch registry.

    Do not overwrite an existing version or manufacture a build suffix.
    Caller owns the transaction. Historical candidates stay in the archive.
    """
    from datetime import date, datetime, time, timezone

    history = load_history()
    source = session.scalar(select(Source).where(
        Source.kind == "publisher", Source.external_id == "ea-sims4-patch-notes"
    ))
    if source is None:
        source = Source(
            kind="publisher", external_id="ea-sims4-patch-notes",
            name="EA — The Sims 4 patch notes", base_url=history["sources"]["ea"]
        )
        session.add(source)
        session.flush()
    result = {"inserted": 0, "existing": 0, "conflicts": 0}
    seen_at = datetime.combine(date.fromisoformat(history["retrieved_on"]), time.min, tzinfo=timezone.utc)
    for entry in history["official_builds"]:
        existing = session.scalar(select(GamePatch).where(
            GamePatch.normalized_version == entry["version"]
        ))
        released = date.fromisoformat(entry["released_on"])
        if existing is not None:
            if existing.platform != entry["platform"] or (
                existing.released_at is not None and existing.released_at.date() != released
            ):
                result["conflicts"] += 1
            else:
                result["existing"] += 1
            continue
        session.add(GamePatch(
            normalized_version=entry["version"], platform=entry["platform"],
            released_at=datetime.combine(released, time.min, tzinfo=timezone.utc),
            source_id=source.id, source_url=entry["source_url"], retrieved_at=seen_at
        ))
        result["inserted"] += 1
    session.flush()
    return result


if __name__ == "__main__":
    import argparse
    from app.db.session import SessionFactory

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--strict", action="store_true", help="Roll back on any conflict")
    args = parser.parse_args()
    with SessionFactory.begin() as session:
        result = import_official_builds(session)
        print(json.dumps(result, sort_keys=True))
        if args.strict and result["conflicts"]:
            raise RuntimeError("Patch history conflicts require operator review")
