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


def history_coverage(history: dict[str, Any] | None = None) -> dict[str, Any]:
    """Count distinct platform/version pairs, never raw duplicated observations."""
    history = load_history() if history is None else history
    official = history["official_builds"]
    numbered = history.get("numbered_builds", [])
    community = [*history.get("community_builds", []), *numbered]
    def key(row):
        return row["platform"], row["version"]

    confirmed = {key(row) for row in official}
    historical = {key(row) for row in community}
    numbered_keys = {key(row) for row in numbered}
    dates: dict[tuple[str, str], set[str]] = {}
    for row in [*official, *community]:
        dates.setdefault(key(row), set()).add(row["released_on"])
    disputed = {pair for pair, values in dates.items() if len(values) > 1}
    for conflict in history.get("publisher_disputes", []):
        disputed.update(key(row) for row in (conflict["previous"], conflict["observed"]))
    by_day: dict[tuple[str, str], set[str]] = {}
    for row in official:
        by_day.setdefault((row["platform"], row["released_on"]), set()).add(row["version"])
    for row in community:
        other = by_day.get((row["platform"], row["released_on"]), set())
        if other - {row["version"]}:
            disputed.add(key(row))
    platforms = {}
    for platform in ("windows", "mac"):
        base = {pair for pair in numbered_keys if pair[0] == platform}
        matches = base & confirmed
        platforms[platform] = {
            "numbered_builds": len(base),
            "publisher_matches": len(matches),
            "publisher_unmatched": len(base - confirmed),
            "disputed_numbered_builds": len(base & disputed),
        }
    return {
        "catalog_version": history["catalog_version"],
        "coverage": "partial",
        "numbered_patches": len({row["patch_number"] for row in history.get("numbered_patches", [])}),
        "numbered_builds": len(numbered_keys),
        "community_unique_builds": len(historical),
        "publisher_builds": len(confirmed),
        "numbered_publisher_matches": len(numbered_keys & confirmed),
        "numbered_publisher_unmatched": len(numbered_keys - confirmed),
        "disputed_numbered_builds": len(numbered_keys & disputed),
        "platforms": platforms,
    }


def history_gaps(history: dict[str, Any] | None = None, year: int | None = None) -> dict[str, Any]:
    """Deterministic review queue from the numbered archive; no guessed builds."""
    history = load_history() if history is None else history
    confirmed = {(r["platform"], r["version"]) for r in history["official_builds"]}
    groups: dict[int, list[dict[str, Any]]] = {}
    for row in history.get("numbered_builds", []):
        if (row["platform"], row["version"]) in confirmed:
            continue
        if year is not None and int(row["released_on"][:4]) != year:
            continue
        groups.setdefault(row["patch_number"], []).append(row)
    items = []
    for number, rows in sorted(groups.items()):
        dates = sorted({row["released_on"] for row in rows})
        items.append({
            "patch_number": number,
            "reported_dates": dates,
            "missing_builds": sorted(rows, key=lambda row: (row["platform"], row["version"])),
            "review_status": "publisher_evidence_required",
        })
    return {
        "catalog_version": history["catalog_version"],
        "year": year,
        "patch_count": len(items),
        "build_count": sum(len(item["missing_builds"]) for item in items),
        "items": items,
    }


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
