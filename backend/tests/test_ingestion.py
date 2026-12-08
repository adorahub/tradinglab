import hashlib

from fastapi.testclient import TestClient

from backend import ingestion
from backend.main import app

VALID = {"broker_login": "42", "broker_server": "Demo-MT5", "currency": "USD", "deals": []}
AUTH = {"Authorization": "Bearer " + "a" * 43}


def test_storage_configuration(monkeypatch):
    monkeypatch.delenv("DATABASE_URL", raising=False)
    assert TestClient(app, base_url="https://testserver").post("/api/connector/deals", json=VALID, headers=AUTH).status_code == 503


def test_authorization_and_body_limits(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "configured")
    client = TestClient(app, base_url="https://testserver")
    assert client.post("/api/connector/deals", json=VALID).status_code == 401
    assert client.post("/api/connector/deals", content=b"x" * (256 * 1024 + 1), headers=AUTH).status_code == 413
    assert client.post("/api/connector/deals", json={**VALID, "currency": "US"}, headers=AUTH).status_code == 422


def test_heartbeat_passes_digest_to_database(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "configured")

    def fake_storage(dsn, digest, batch):
        assert dsn == "configured"
        assert digest == hashlib.sha256(b"a" * 43).digest()
        assert batch.broker_login == "42"
        return {"accepted": 0, "inserted": 0}

    monkeypatch.setattr(ingestion, "ingest_batch", fake_storage)
    response = TestClient(app, base_url="https://testserver").post("/api/connector/deals", json=VALID, headers=AUTH)
    assert response.json() == {"accepted": 0, "inserted": 0}
