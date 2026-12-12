from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError

from app.main import app, engine

client = TestClient(app)


def test_liveness_and_readiness_are_distinct():
    assert client.get("/health").json() == {"status": "ok"}
    response = client.get("/ready")
    assert response.status_code == 200
    assert response.json() == {"status": "ready"}


def test_empty_catalog_is_not_complete():
    response = client.get("/catalog/status")
    assert response.status_code == 200
    result = response.json()
    assert result["status"] == "incomplete"
    assert result["coverage"] == "unknown"
    assert result["counts"]["mods"] == 0
    assert result["latest_evidence_retrieved_at"] is None


def test_database_failure_does_not_break_liveness_or_expose_error(monkeypatch):
    def fail():
        raise OperationalError("private connection", {}, Exception("private credentials"))

    monkeypatch.setattr(engine, "connect", fail)
    assert client.get("/health").status_code == 200
    for path in ("/ready", "/catalog/status"):
        response = client.get(path)
        assert response.status_code == 503
        assert response.json() == {"status": "unavailable"}
