from datetime import date

from fastapi.testclient import TestClient

from backend.main import app
from backend.market import database, midnight, read_upload, set_dataset, write_rows
from backend.market_providers import PROVIDERS
from backend.market_sync import sync_watches


def test_histdata_minute_format_converts_fixed_est_without_daylight_saving():
    rows, _ = read_upload(
        b"20260701 090000;1.1;1.3;1.0;1.2;0\n20260701 090100;1.2;1.3;1.1;1.2;0",
        "histdata", 60,
    )
    assert rows[0][0] == midnight(date(2026, 7, 1)) + 14 * 3600
    assert rows[0][-1] is None


def test_current_sync_recovers_gaps_and_keeps_forming_candle_out_of_history(monkeypatch, tmp_path):
    monkeypatch.setenv("TRADELAB_MARKET_DIR", str(tmp_path))
    moment = midnight(date(2026, 12, 7)) + 640
    now = [moment]
    monkeypatch.setattr("backend.market_sync.time", lambda: now[0])

    class Feed:
        page_size = 20
        fail = False

        def candles(self, symbol, start, end, interval):
            if self.fail:
                raise RuntimeError("feed down")
            return [(stamp, 4, 8, 3, 6, 5) for stamp in range(start, end, interval)]

        def quote(self, symbol):
            return 6.1, now[0] - 2

    feed = Feed()
    monkeypatch.setitem(PROVIDERS, "sync-test", feed)
    with TestClient(app, base_url="http://localhost", client=("127.0.0.1", 50000)) as client:
        with database() as db:
            set_dataset(db, "test", "BTC-USD", "BTC / USD", "sync-test", "Crypto spot", "USD", 60, 1, .01)
            write_rows(db, "test", [(moment // 60 * 60 - 180, 4, 8, 3, 6, 5)])
        base = "/api/market/datasets/test"
        assert client.post(base + "/current/enable").status_code == 200
        sync_watches()
        snapshot = client.get(base + "/current").json()
        assert snapshot["status"] == "polled" and snapshot["forming"]["time"] == moment // 60 * 60
        stored = client.get(base + "/candles").json()["candles"]
        assert len(stored) == 3 and stored[-1]["time"] == snapshot["forming"]["time"] - 60
        feed.fail = True
        now[0] += 180
        sync_watches()
        disconnected = client.get(base + "/current").json()
        assert disconnected["status"] == "disconnected" and disconnected["forming"] is None
        assert disconnected["last_success"] == moment
        feed.fail = False
        sync_watches()
        assert len(client.get(base + "/candles").json()["candles"]) == 6
        now[0] += 65
        stale = client.get(base + "/current").json()
        assert stale["status"] == "stale" and stale["forming"] is None


def test_archive_excludes_padded_and_duplicate_minutes(monkeypatch, tmp_path):
    from backend.archive import DATASET, import_archive

    monkeypatch.setenv("TRADELAB_MARKET_DIR", str(tmp_path / "market"))
    first = midnight(date(2025, 1, 1))
    original = tmp_path / "archive.csv"
    original.write_text(
        "timestamp,open,high,low,close,volume\n"
        f"{first},10,12,9,11,2\n{first + 60},11,11,11,11,0\n"
        f"{first + 120},11,13,10,12,3\n{first + 120},11,13,10,12,3\n"
    )
    assert import_archive([original], date(2025, 1, 1)) == (2, first, first + 120, 1, 1)
    import_archive([original], date(2025, 1, 1))
    with database() as db:
        assert db.execute("SELECT count(*) FROM candles WHERE dataset=?", [DATASET]).fetchone() == (2,)
