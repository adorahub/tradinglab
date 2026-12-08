import hashlib
import os
from uuid import uuid4

import psycopg
import pytest
from fastapi.testclient import TestClient

from backend import accounts
from backend.main import app


def test_pairing_transport_and_auth():
    client = TestClient(app)
    assert client.get("/api/accounts").status_code == 403
    assert client.post("/api/connector/deals", json={}).status_code == 403


def test_supabase_actor_comes_from_validated_session(monkeypatch):
    actor = uuid4()
    monkeypatch.setenv("EDGEAURA_SUPABASE_URL", "https://auth.example.invalid")
    monkeypatch.setenv("EDGEAURA_SUPABASE_PUBLISHABLE_KEY", "public-example")
    monkeypatch.delenv("DATABASE_URL", raising=False)

    def get(url, headers, timeout):
        assert url == "https://auth.example.invalid/auth/v1/user"
        assert headers["Authorization"] == "Bearer fixture-session"
        return accounts.httpx.Response(200, json={"id": str(actor)})

    monkeypatch.setattr(accounts.httpx, "get", get)
    client = TestClient(app, base_url="https://testserver")
    assert client.get("/api/accounts").status_code == 401
    response = client.get("/api/accounts", headers={"Authorization": "Bearer fixture-session"})
    assert response.status_code == 503
    assert response.json()["detail"] == "Connector storage is not configured"
    assert response.headers["cache-control"] == "no-store"


@pytest.mark.skipif(not os.environ.get("TRADELAB_TEST_DATABASE_URL"), reason="Isolated PostgreSQL required")
def test_pair_snapshots_history_rotation_and_owner_isolation(monkeypatch):
    dsn = os.environ["TRADELAB_TEST_DATABASE_URL"]
    monkeypatch.setenv("DATABASE_URL", dsn)
    first, other = uuid4(), uuid4()

    def fake_identity():
        return actor[0]

    actor = [first]
    app.dependency_overrides[accounts.user_id] = fake_identity
    with psycopg.connect(dsn) as db:
        db.execute("INSERT INTO auth.users(id) VALUES (%s),(%s)", (first, other))
    try:
        client = TestClient(app, base_url="https://testserver")
        response = client.post("/api/accounts", json={
            "label": "Broker demo", "category": "demo", "broker": "Fixture Broker",
            "broker_login": "42", "broker_server": "Demo-MT5", "currency": "USD",
        })
        assert response.status_code == 201, response.text
        assert response.headers["cache-control"] == "no-store"
        info = response.json()
        path = "/api/accounts/" + info["id"]
        assert client.get("/api/accounts").json()[0]["status"] == "awaiting"
        assert info["token"] not in client.get("/api/accounts").text
        with psycopg.connect(dsn) as db:
            stored = db.execute("SELECT token_digest FROM connector.credentials WHERE account_id=%s", (info["id"],)).fetchone()[0]
        assert stored == hashlib.sha256(info["token"].encode()).digest()

        position = {"ticket": "92", "identifier": "12", "symbol": "GBPUSD", "kind": 0, "volume": 0.1,
                    "opened_msc": 1765160000000, "entry_price": 1.2, "current_price": 1.21, "stop_loss": 1.19,
                    "take_profit": 1.3, "profit": 8.50, "swap": -0.25}
        snapshot = {"balance": 10000.0, "equity": 10008.5, "floating": 8.5, "positions": [position], "orders": []}
        progress = {"generation": 1, "received": 2, "total": 2, "history_from": 1764000000, "scan_id": 1765160000}
        entry = {"deal_ticket": "1", "order_ticket": "2", "position_identifier": "71", "broker_time_msc": 1765160000000,
                 "symbol": "GBPUSD", "deal_type": 0, "entry": 0, "reason": 1, "price": 1.2, "volume": .2,
                 "profit": 0, "commission": -1, "swap": 0, "fee": 0, "stop_loss": 1.19, "take_profit": 1.3,
                 "order_kind": 2, "order_placed_msc": 1765159999000}
        exit = dict(entry, deal_ticket="3", broker_time_msc=1765163600000, deal_type=1, entry=1,
                    profit=50, commission=-1, swap=-2, price=1.3)
        envelope = {"broker_login": "42", "broker_server": "Demo-MT5", "currency": "USD", "deals": [entry, exit],
                    "snapshot": snapshot, "progress": progress}
        send = lambda token: client.post("/api/connector/deals", json=envelope, headers={"Authorization": "Bearer " + token})
        assert send(info["token"]).json()["sync_request"] == 1
        first_status = client.get("/api/accounts").json()[0]
        assert first_status["status"] == "connected"
        assert first_status["realized"] == 46 and first_status["snapshot"]["equity"] == 10008.5
        position["stop_loss"] = 1.205
        assert send(info["token"]).json()["inserted"] == 0
        assert client.get("/api/accounts").json()[0]["last_history_at"] == first_status["last_history_at"]
        changes = client.get(path + "/position-updates").json()
        assert changes[0]["after_levels"]["stop_loss"] == 1.205
        trade = client.get(path + "/journal").json()["trades"][0]
        assert trade["net"] == 46 and trade["swap"] == -2 and trade["order_kind"] == 2
        assert trade["exit_fills"][0]["volume"] == .2

        actor[0] = other
        assert client.get("/api/accounts").json() == []
        assert client.get(path + "/journal").status_code == 404
        assert client.patch(path, json={"label": "Unauthorised"}).status_code == 404
        assert client.post(path + "/rotate").status_code == 404

        actor[0] = first
        assert client.patch(path, json={"label": "Renamed demo"}).json()["label"] == "Renamed demo"
        assert client.post(path + "/sync").status_code == 200
        assert send(info["token"]).json()["sync_request"] == 2
        assert client.get("/api/accounts").json()[0]["status"] == "synchronizing"
        assert client.post(path + "/disconnect").status_code == 200
        assert send(info["token"]).status_code == 401
        replacement = client.post(path + "/rotate").json()["token"]
        assert replacement != info["token"]
        assert send(info["token"]).status_code == 401
        assert send(replacement).status_code == 200
    finally:
        app.dependency_overrides.pop(accounts.user_id, None)
        with psycopg.connect(dsn) as db:
            db.execute("DELETE FROM auth.users WHERE id IN (%s,%s)", (first, other))


@pytest.mark.skipif(not os.environ.get("TRADELAB_TEST_DATABASE_URL"), reason="Isolated PostgreSQL required")
def test_hosted_worker_encryption_activity_and_disconnect(monkeypatch):
    from datetime import datetime, timezone
    from types import SimpleNamespace

    from cryptography.fernet import Fernet

    from backend.hosted_mt5_worker import process_job
    from backend.integrations.mt5 import MT5Adapter

    dsn = os.environ["TRADELAB_TEST_DATABASE_URL"]
    monkeypatch.setenv("DATABASE_URL", dsn)
    cipher = Fernet(Fernet.generate_key())
    token = "w" * 43
    monkeypatch.setenv("EDGEAURA_MT5_WORKER_TOKEN", token)
    monkeypatch.setattr(accounts, "hosted_cipher", lambda: cipher)
    owner = uuid4()
    actor = [owner]
    app.dependency_overrides[accounts.user_id] = lambda: actor[0]
    password = "fixture-investor-only"
    body = {"label": "Hosted", "category": "demo", "broker": "Fixture Broker", "broker_login": "42",
            "broker_server": "Fixture-MT5", "currency": "USD", "investor_password": password}
    with psycopg.connect(dsn) as db:
        db.execute("INSERT INTO auth.users(id) VALUES (%s)", (owner,))
    try:
        client = TestClient(app, base_url="https://testserver")
        assert client.post("/api/accounts/hosted-mt5", json=body).status_code == 503
        assert client.post("/api/worker/mt5/claim", json={"worker_id": "fixture-one"}).status_code == 401
        worker = TestClient(app, base_url="https://testserver/api/worker/mt5/",
                            headers={"Authorization": "Bearer " + token})
        claim = lambda name: worker.post("claim", json={"worker_id": name})
        assert claim("fixture-one").json() == {"job": None}
        invalid = client.post("/api/accounts/hosted-mt5", json={**body, "investor_password": {"private": password}})
        assert invalid.status_code == 422 and password not in invalid.text
        response = client.post("/api/accounts/hosted-mt5", json=body)
        assert response.status_code == 201, response.text
        assert password not in response.text
        identifier = response.json()["id"]
        path = "/api/accounts/" + identifier
        assert client.get("/api/accounts").json()[0]["status"] == "awaiting"
        from concurrent.futures import ThreadPoolExecutor

        with ThreadPoolExecutor(max_workers=2) as pool:
            responses = list(pool.map(claim, ("fixture-one", "fixture-two")))
        assert all(response.status_code == 200 for response in responses)
        jobs = [response.json()["job"] for response in responses if response.json()["job"] is not None]
        assert len(jobs) == 1
        job = jobs[0]
        assert password not in str(job)
        assert cipher.decrypt(job["encrypted_password"].encode()) == password.encode()
        assert worker.post("finish", headers={"X-Sync-Lease": "x" * 43}).status_code == 409
        fill = SimpleNamespace(ticket=1, order=1, position_id=5, time_msc=1765160000000, symbol="EURUSD",
                               type=0, entry=0, reason=1, price=1.2, volume=0.1, profit=0,
                               commission=-0.5, swap=-0.23, fee=-0.1)
        ledger = SimpleNamespace(**{**vars(fill), "ticket": 2, "type": 7, "profit": -2, "symbol": ""})

        def initialize(path, **kwargs):
            assert kwargs["password"] == password
            return True

        adapter = SimpleNamespace(
            initialize=initialize,
            account_info=lambda: SimpleNamespace(login=42, server="Fixture-MT5", currency="USD", trade_allowed=False,
                                                 balance=1000, equity=1002, profit=2),
            terminal_info=lambda: SimpleNamespace(tradeapi_disabled=True),
            positions_get=lambda: (), orders_get=lambda: (), history_deals_get=lambda *_: (fill, ledger),
            history_orders_get=lambda *_: (), shutdown=lambda: None,
        )
        process_job(worker, MT5Adapter(adapter, "terminal64.exe"), job, cipher, datetime(2025, 1, 1, tzinfo=timezone.utc))
        assert worker.post("finish", headers={"X-Sync-Lease": job["lease"]}).status_code == 409
        account = client.get("/api/accounts").json()[0]
        assert account["status"] == "connected"
        assert account["commission"] == -0.5 and account["swap"] == -0.23 and account["fee"] == -0.1
        assert client.get(path + "/activity").json()["records"][0]["deal_type"] == 7
        assert len(client.get(path + "/activity?before=1765160000000:2").json()["records"]) == 1
        actor[0] = uuid4()
        assert client.get(path + "/activity").status_code == 404
        actor[0] = owner
        assert client.post(path + "/sync").status_code == 200
        job = claim("fixture-one").json()["job"]
        original_info = adapter.account_info
        adapter.account_info = lambda: SimpleNamespace(**{**vars(original_info()), "trade_allowed": True})
        process_job(worker, MT5Adapter(adapter, "terminal64.exe"), job, cipher, datetime(2025, 1, 1, tzinfo=timezone.utc))
        assert client.get("/api/accounts").json()[0]["status"] == "error"
        assert "Trading access detected" in client.get("/api/accounts").json()[0]["error"]
        assert client.post(path + "/hosted-reconnect", json={"investor_password": password}).status_code == 200
        job = claim("fixture-one").json()["job"]
        assert client.post(path + "/disconnect").status_code == 200
        assert worker.post("finish", headers={"X-Sync-Lease": job["lease"]}).status_code == 409
        with accounts.connection() as db:
            assert db.execute("SELECT encrypted_password FROM connector.hosted_mt5 WHERE account_id=%s", (identifier,)).fetchone()["encrypted_password"] is None
    finally:
        app.dependency_overrides.pop(accounts.user_id, None)
        with psycopg.connect(dsn) as db:
            db.execute("DELETE FROM connector.hosted_mt5_workers WHERE worker_id IN ('fixture-one','fixture-two')")
            db.execute("DELETE FROM auth.users WHERE id=%s", (owner,))
