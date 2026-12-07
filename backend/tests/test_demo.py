from fastapi.testclient import TestClient

from backend.main import app


def test_health():
    assert TestClient(app).get("/api/health").json() == {"status": "ok"}


def test_demo_is_idempotent_and_explicitly_labeled(tmp_path, monkeypatch):
    monkeypatch.setenv("TRADELAB_DEMO_DB", str(tmp_path / "demo.sqlite3"))
    client = TestClient(app)
    response = client.get("/api/demo")
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    demo = response.json()
    assert demo["environment"] == "demo"
    assert demo["currency"] == "USD"
    assert demo == client.get("/api/demo").json()
    trades = demo["trades"]
    assert len(trades) == len({trade["id"] for trade in trades})
    assert trades == sorted(trades, key=lambda trade: (trade["closed_at"], trade["id"]))
    assert all(trade["costs_cents"] >= 0 for trade in trades)


def test_unknown_routes_return_404():
    assert TestClient(app).get("/api/unknown").status_code == 404
