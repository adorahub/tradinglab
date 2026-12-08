"""Persisted, read-only current market synchronization for selected provider datasets."""

import asyncio
import json
import math
from time import time

from fastapi import HTTPException, Request
from starlette.concurrency import run_in_threadpool

from .market import browser_origin, checked_rows, database, dataset_row, records, router, snapshot, write_rows
from .market_providers import PROVIDERS

POLL_SECONDS = 15
MAX_WATCHES = 4
MAX_PAGES = 2
MAX_SNAPSHOT_AGE = 60


@router.get("/datasets/{dataset}/current")
def current(dataset: str):
    with database() as db:
        meta = dataset_row(db, dataset)
        state = records(db, "SELECT * FROM market_watches WHERE dataset=?", [dataset])
    supported = callable(getattr(PROVIDERS.get(meta["provider"]), "quote", None))
    if not state:
        return {"supported": supported, "enabled": False, "status": "historical", "session": "Unknown"}
    state = state[0]
    now = int(time())
    snapshot_at = state["last_success"]
    quote_at = state["quote_at"]
    if not state["enabled"]:
        status = "historical"
    elif state["error"]:
        status = "disconnected"
    elif not snapshot_at:
        status = "connecting"
    elif now - snapshot_at > MAX_SNAPSHOT_AGE or not quote_at or now - quote_at > MAX_SNAPSHOT_AGE:
        status = "stale"
    else:
        status = "polled"
    forming = json.loads(state["forming"]) if state["forming"] else None
    if status != "polled" or (forming and forming["time"] != now // meta["interval"] * meta["interval"]):
        forming = None
    return {**state, "supported": supported, "status": status, "forming": forming}


@router.post("/datasets/{dataset}/current/{action}")
def set_watch(dataset: str, action: str, request: Request):
    browser_origin(request)
    if action not in ("enable", "disable"):
        raise HTTPException(404, "Unknown synchronization action")
    enable = action == "enable"
    with database() as db:
        metadata = dataset_row(db, dataset)
        adapter = PROVIDERS.get(metadata["provider"])
        if not callable(getattr(adapter, "quote", None)):
            raise HTTPException(422, "This historical source does not provide a current quote")
        previous = db.execute("SELECT enabled FROM market_watches WHERE dataset=?", [dataset]).fetchone()
        if enable and (not previous or not previous[0]):
            if db.execute("SELECT count(*) FROM market_watches WHERE enabled").fetchone()[0] >= MAX_WATCHES:
                raise HTTPException(429, "Up to four datasets can synchronize at once")
        db.execute("""INSERT INTO market_watches(dataset, enabled) VALUES (?,?)
            ON CONFLICT (dataset) DO UPDATE SET enabled=excluded.enabled, error=NULL, last_success=NULL""",
                   [dataset, enable])
    return {"enabled": enable}


def sync_dataset(metadata, now):
    dataset = metadata["id"]
    interval = metadata["interval"]
    provider = PROVIDERS[metadata["provider"]]
    opening = now // interval * interval
    with database() as db:
        state = db.execute("SELECT next_time FROM market_watches WHERE dataset=? AND enabled", [dataset]).fetchone()
        if not state:
            return
        last = db.execute("SELECT max(time) FROM candles WHERE dataset=?", [dataset]).fetchone()[0]
    cursor = state[0] if state[0] is not None else (last + interval if last is not None else opening - interval * min(provider.page_size, 250))
    for _ in range(MAX_PAGES):
        if cursor >= opening:
            break
        end = min(opening, cursor + provider.page_size * interval)
        candles = checked_rows((row for row in provider.candles(metadata["symbol"], cursor, end, interval) if cursor <= row[0] < end), interval)
        # An empty page does not prove that the range is complete. Leave it retryable.
        if not candles:
            break
        with database() as db:
            if not db.execute("SELECT 1 FROM market_watches WHERE dataset=? AND enabled", [dataset]).fetchone():
                return
            db.begin()
            write_rows(db, dataset, candles)
            snapshot(db, dataset, candles[0][0], candles[-1][0] + interval)
            db.execute("UPDATE market_watches SET next_time=? WHERE dataset=?", [end, dataset])
            db.commit()
        cursor = end
    price, quote_at = provider.quote(metadata["symbol"])
    if not math.isfinite(price) or price <= 0 or not 0 < quote_at <= int(time()) + 5:
        raise ValueError("Provider returned an invalid quote")
    partial = checked_rows((row for row in provider.candles(metadata["symbol"], opening, opening + interval, interval) if row[0] == opening), interval)
    forming = dict(zip(("time", "open", "high", "low", "close", "volume"), partial[0])) if partial else None
    session = "24/7 scheduled venue" if metadata["asset_class"] == "Crypto spot" else "Unknown"
    with database() as db:
        db.execute("""UPDATE market_watches SET price=?, quote_at=?, last_success=?, forming=?, session=?, error=NULL
            WHERE dataset=? AND enabled""", [price, quote_at, int(time()), json.dumps(forming) if forming else None, session, dataset])


def sync_watches():
    with database() as db:
        watched = records(db, """SELECT d.* FROM datasets d JOIN market_watches w ON w.dataset=d.id
            WHERE w.enabled ORDER BY coalesce(w.last_success,0) LIMIT ?""", [MAX_WATCHES])
    for item in watched:
        try:
            sync_dataset(item, int(time()))
        except Exception:
            with database() as db:
                db.execute("UPDATE market_watches SET error=? WHERE dataset=? AND enabled",
                           ["Provider synchronization failed. Stored history remains available.", item["id"]])


async def market_poll():
    while True:
        await run_in_threadpool(sync_watches)
        await asyncio.sleep(POLL_SECONDS)
