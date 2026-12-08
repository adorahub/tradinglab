import io
import csv
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient

from backend.main import app
from backend.market import midnight
from backend.market_providers import PROVIDERS


@pytest.fixture
def client(monkeypatch, tmp_path):
    monkeypatch.setenv("TRADELAB_MARKET_DIR", str(tmp_path))
    with TestClient(app, base_url="http://localhost", client=("127.0.0.1", 50000)) as test_client:
        yield test_client


CSV = b"time,open,high,low,close,volume\n2026-01-01T00:00:00Z,10,12,9,11,2\n2026-01-01T00:01:00Z,11,12,10,11,5\n2026-01-01T00:01:00Z,11,12,10,11,5\n2026-01-01T00:02:00Z,11,13,10,12,7"
PARAMS = {"symbol": "TEST", "interval": 60, "quote": "USD", "contract": 100, "step": 0.01}


def test_import_quality_pagination_and_parquet_roundtrip(client):
    result = client.post("/api/market/import", params=PARAMS, content=CSV)
    assert result.status_code == 201, result.text
    dataset = result.json()["id"]
    assert result.json()["duplicate_rows"] == 1
    info = client.get("/api/market/datasets").json()[0]
    assert info["candle_count"] == 3 and info["parquet_bytes"] > 0
    assert info["unobserved_buckets"] is None
    base = f"/api/market/datasets/{dataset}"
    latest = client.get(base + "/candles", params={"limit": 2}).json()
    rows = latest["candles"]
    assert [row["volume"] for row in rows] == [5, 7]
    assert latest["has_before"] and not latest["has_after"]
    earlier = client.get(base + "/candles", params={"before": rows[0]["time"]}).json()
    assert len(earlier["candles"]) == 1 and earlier["has_after"]
    start, end = info["earliest"], info["latest"] + 60
    exported = client.get(base + "/export", params={"start": start, "end": end})
    assert len(list(csv.DictReader(io.StringIO(exported.text)))) == 3
    parquet = client.get(base + "/export", params={"start": start, "end": end, "format_name": "parquet"})
    assert parquet.status_code == 200 and parquet.content.startswith(b"PAR1")
    copy = client.post("/api/market/import", params={**PARAMS, "format_name": "parquet"}, content=parquet.content)
    assert copy.status_code == 201 and copy.json()["candles"] == 3
    assert client.delete(base).status_code == 200
    assert len(client.get("/api/market/datasets").json()) == 1


def test_invalid_import_and_cross_site_mutation(client):
    assert client.post("/api/market/import", params=PARAMS, content=CSV.replace(b"11,5", b"14,5")).status_code == 422
    assert client.post("/api/market/import", params=PARAMS, content=CSV, headers={"Sec-Fetch-Site":"cross-site"}).status_code == 403


def test_provider_download_checkpoints_resume_and_do_not_duplicate(client, monkeypatch):
    class Provider:
        intervals = (86400,)
        page_size = 1
        failed = False

        def discover(self):
            return [{"symbol":"BTC-USD", "name":"Bitcoin / Dollar", "exchange":"Sample", "asset_class":"Crypto spot", "quote_currency":"USD"}]

        def candles(self, symbol, start, end, interval):
            if start == midnight(date(2026, 1, 2)) and not self.failed:
                self.failed = True
                raise RuntimeError("fixture provider temporarily unavailable")
            return [(start, 1, 2, 0, 2, 10)]

    monkeypatch.setitem(PROVIDERS, "fixture", Provider())
    monkeypatch.setattr("backend.market.sleep", lambda _: None)
    assert client.get("/api/market/catalog", params={"q":"bitcoin","provider":"fixture"}).json()["total"] == 1
    body = {"provider":"fixture","symbol":"BTC-USD","interval":86400,"start":"2026-01-01","end":"2026-01-04"}
    request = client.post("/api/market/jobs", json=body)
    assert request.status_code == 202, request.text
    job = client.get("/api/market/jobs").json()[0]
    assert job["status"] == "failed" and job["cursor"] - job["start_time"] == timedelta(days=1).total_seconds()
    assert client.post(f"/api/market/jobs/{job['id']}/resume").status_code == 200
    assert client.get("/api/market/jobs").json()[0]["status"] == "complete"
    assert client.get("/api/market/datasets").json()[0]["candle_count"] == 3
    assert client.post("/api/market/jobs", json=body).status_code == 202
    assert client.get("/api/market/datasets").json()[0]["candle_count"] == 3
