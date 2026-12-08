"""Import the documented ff137 Bitstamp BTC/USD archive into local storage."""

import argparse
from datetime import date
from pathlib import Path

from .market import database, midnight, set_dataset, snapshot

DATASET = "bitstamp-archive-BTC-USD-60"
SCANNER = """read_csv(?, header=true, auto_detect=false,
    columns={'timestamp':'BIGINT','open':'DOUBLE','high':'DOUBLE','low':'DOUBLE','close':'DOUBLE','volume':'DOUBLE'})"""


def import_archive(files: list[Path], since: date) -> tuple[int, int, int, int, int]:
    with database() as db:
        db.execute(f"""CREATE TEMP TABLE archive_source AS SELECT timestamp AS time, open, high, low, close, volume
            FROM {SCANNER} WHERE timestamp>=?""", [[str(path) for path in files], midnight(since)])
        invalid = db.execute("""SELECT count(*) FROM archive_source
            WHERE time % 60 <> 0 OR time > epoch(current_timestamp)
            OR open IS NULL OR high IS NULL OR low IS NULL OR close IS NULL OR volume IS NULL
            OR NOT (isfinite(open) AND isfinite(high) AND isfinite(low) AND isfinite(close) AND isfinite(volume))
            OR low <= 0 OR high < greatest(open, close) OR low > least(open, close) OR volume < 0""").fetchone()[0]
        if invalid:
            raise ValueError(f"{invalid} invalid rows in the selected range")
        conflicting = db.execute("""SELECT count(*) FROM
            (SELECT time FROM archive_source WHERE volume>0 GROUP BY time
             HAVING count(DISTINCT row(open, high, low, close, volume)) > 1)""").fetchone()[0]
        if conflicting:
            raise ValueError(f"{conflicting} conflicting candle timestamps")
        count, low, high, zero, duplicates = db.execute("""
            SELECT count(DISTINCT time) FILTER (volume>0),
              min(time) FILTER (volume>0), max(time) FILTER (volume>0), count(*) FILTER (volume=0),
              count(*) FILTER (volume>0) - count(DISTINCT time) FILTER (volume>0)
            FROM archive_source""").fetchone()
        if not count:
            raise ValueError("No positive-volume candles in the selected range")
        db.begin()
        set_dataset(db, DATASET, "BTC-USD", "Bitcoin / US dollar", "bitstamp-archive", "Crypto spot", "USD", 60, 1, .00000001)
        db.execute("""INSERT INTO candles SELECT DISTINCT ?, time, open, high, low, close, volume
            FROM archive_source WHERE volume>0 ORDER BY time ON CONFLICT (dataset,time) DO NOTHING""", [DATASET])
        db.execute("UPDATE datasets SET updated_at=current_timestamp WHERE id=?", [DATASET])
        db.commit()
        snapshot(db, DATASET, low, high + 60)
        return count, low, high, zero, duplicates


if __name__ == "__main__":
    from datetime import datetime, timezone

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("files", type=Path, nargs="+", help="Original archive CSV or CSV.GZ files")
    parser.add_argument("--since", type=date.fromisoformat, default=date(2016, 12, 1))
    args = parser.parse_args()
    count, low, high, zero, dup = import_archive(args.files, args.since)
    print(f"{DATASET}: {count:,} distinct observed candles. Excluded {zero:,} zero-volume rows; {dup:,} duplicate rows.")
    print(datetime.fromtimestamp(low, timezone.utc).isoformat(), datetime.fromtimestamp(high, timezone.utc).isoformat())
