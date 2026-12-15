from fastapi.testclient import TestClient
from sqlalchemy import select

from app.domain import GamePatch
from app.main import app
from app.services.game_patch_history import history_coverage, history_gaps, import_official_builds, load_history


def test_history_preserves_reported_precision_and_official_sources():
    history = load_history()
    assert history["coverage"] == "partial"
    assert {row["reported_date"][:4] for row in history["archive"]} == {
        str(year) for year in range(2014, 2027)
    }
    assert len(history["archive"]) == 186
    keys = [(row["reported_date"], row["reported_version"]) for row in history["archive"]]
    assert len(set(keys)) == len(keys)
    assert any(row["reported_version"] == "1.113.297" for row in history["archive"])
    assert len(history["official_builds"]) == 272
    assert all(len(row["version"].split(".")) == 4 for row in history["official_builds"])
    assert len({(row["platform"], row["version"]) for row in history["official_builds"]}) == len(history["official_builds"])
    assert all(len(row["page_sha256"]) == 64 for row in history["official_builds"] if "page_sha256" in row)
    assert len(history["community_builds"]) == 179
    assert {row["patch_number"] for row in history["numbered_patches"]} == set(range(1, 211))
    assert len(history["numbered_builds"]) == 401
    assert all(row["status"] == "community_reported" for row in history["numbered_builds"])
    assert all(row["source_url"].endswith(str(row["patch_number"])) for row in history["numbered_builds"])
    assert all(row["status"] == "community_reported" for row in history["community_builds"])
    assert any(row["version"] == "1.7.65.1020" for row in history["community_builds"])
    assert TestClient(app).get("/v1/game-content/patch-history").json() == history


def test_import_uses_existing_game_patch_model_idempotently(db_session):
    first = import_official_builds(db_session)
    assert first["inserted"] == 272
    second = import_official_builds(db_session)
    assert second == {"inserted": 0, "existing": 272, "conflicts": 0}
    builds = list(db_session.scalars(select(GamePatch)))
    assert len(builds) == 272
    assert {row.platform for row in builds} == {"windows", "mac"}
    assert any(row.normalized_version == "1.4.103.1210" and row.platform == "mac" for row in builds)
    assert any(row.normalized_version == "1.130.84.1020" for row in builds)
    assert not any(row.normalized_version == "1.113.297" for row in builds)
    assert not any(row.normalized_version == "1.7.65.1020" for row in builds)


def test_coverage_counts_unique_builds_and_flags_real_disagreements():
    result = history_coverage()
    assert result["numbered_patches"] == 210
    assert result["numbered_builds"] == 401
    assert result["publisher_builds"] == 272
    assert result["numbered_publisher_matches"] == 263
    assert result["numbered_publisher_matches"] + result["numbered_publisher_unmatched"] == 401
    assert result["disputed_numbered_builds"] > 0
    assert sum(row["numbered_builds"] for row in result["platforms"].values()) == 401
    assert result["coverage"] == "partial"
    response = TestClient(app).get("/v1/game-content/patch-history/coverage")
    assert response.status_code == 200
    assert response.json() == result


def test_history_gap_queue_matches_coverage_and_filters_by_year():
    result = history_gaps()
    assert result["build_count"] == history_coverage()["numbered_publisher_unmatched"]
    assert result["patch_count"] == len(result["items"])
    selected = history_gaps(year=2018)
    assert selected["build_count"] > 0
    assert all(row["released_on"].startswith("2018-") for item in selected["items"] for row in item["missing_builds"])
    confirmed = {(row["platform"], row["version"]) for row in load_history()["official_builds"]}
    assert all((row["platform"], row["version"]) not in confirmed for item in result["items"] for row in item["missing_builds"])
    client = TestClient(app)
    assert client.get("/v1/game-content/patch-history/gaps?year=2018").json() == selected
    assert client.get("/v1/game-content/patch-history/gaps?year=2013").status_code == 422
