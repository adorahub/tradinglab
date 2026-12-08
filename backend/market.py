"""Local Market Data Center and resumable range ingestion."""

import csv
import io
import math
import os
from contextlib import contextmanager
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from tempfile import NamedTemporaryFile, TemporaryDirectory
from threading import Lock
from time import sleep
from typing import Annotated
from urllib.parse import urlsplit
from uuid import uuid4

import duckdb
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Request
from fastapi.responses import Response
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from .market_providers import PROVIDERS

def local_workspace(request: Request):
    if request.client is None or request.client.host not in ("127.0.0.1", "::1") or request.url.hostname not in ("localhost", "127.0.0.1", "::1"):
        raise HTTPException(403, "Market data storage is available on the local workspace only")


router = APIRouter(prefix="/api/market", tags=["market"], dependencies=[Depends(local_workspace)])
COLUMNS = "time,open,high,low,close,volume"
MAX_UPLOAD = 16 * 1024 * 1024
MAX_ROWS = 200_000
MAX_DOWNLOAD_BUCKETS = 120_000
DB_LOCK = Lock()
WORKER_LOCK = Lock()
SCHEMA = """
CREATE TABLE IF NOT EXISTS datasets (
 id VARCHAR PRIMARY KEY, symbol VARCHAR NOT NULL, name VARCHAR NOT NULL,
 provider VARCHAR NOT NULL, asset_class VARCHAR NOT NULL, quote_currency VARCHAR,
 interval INTEGER NOT NULL, contract_size DOUBLE, lot_step DOUBLE,
 updated_at TIMESTAMPTZ DEFAULT current_timestamp);
CREATE TABLE IF NOT EXISTS candles (
 dataset VARCHAR NOT NULL, time BIGINT NOT NULL, open DOUBLE NOT NULL, high DOUBLE NOT NULL,
 low DOUBLE NOT NULL, close DOUBLE NOT NULL, volume DOUBLE,
 PRIMARY KEY(dataset, time));
CREATE TABLE IF NOT EXISTS download_jobs (
 id VARCHAR PRIMARY KEY, dataset VARCHAR NOT NULL, start_time BIGINT NOT NULL, end_time BIGINT NOT NULL,
 cursor BIGINT NOT NULL, status VARCHAR NOT NULL, error VARCHAR, created TIMESTAMPTZ DEFAULT current_timestamp);
CREATE TABLE IF NOT EXISTS market_watches (
 dataset VARCHAR PRIMARY KEY, enabled BOOLEAN NOT NULL, next_time BIGINT,
 price DOUBLE, quote_at BIGINT, last_success BIGINT, forming VARCHAR,
 session VARCHAR DEFAULT 'Unknown', error VARCHAR);

"""


def market_dir():
    directory = Path(os.environ.get("TRADELAB_MARKET_DIR", ".tradelab-market"))
    directory.mkdir(parents=True, exist_ok=True)
    return directory


@contextmanager
def database():
    # One writer process. Short connections avoid an exclusive file handle while the server is idle.
    with DB_LOCK, duckdb.connect(str(market_dir() / "market.duckdb"), config={"threads": 2}) as db:
        db.execute(SCHEMA)
        yield db


def records(db, query, params=()):
    result = db.execute(query, params)
    names = [column[0] for column in result.description]
    return [dict(zip(names, row)) for row in result.fetchall()]


def checked_rows(rows, interval):
    checked = {}
    for timestamp, opening, high, low, closing, volume in rows:
        fields = [float(item) for item in (opening, high, low, closing)]
        amount = None if volume is None or volume == "" else float(volume)
        stamp = int(timestamp)
        if (stamp <= 0 or stamp >= 4102444800 or stamp % interval or stamp != timestamp
                or not all(math.isfinite(item) for item in fields)
                or fields[1] < max(fields[0], fields[3]) or fields[2] > min(fields[0], fields[3])
                or (amount is not None and (not math.isfinite(amount) or amount < 0))):
            raise ValueError("Invalid timestamp, OHLC or volume")
        values = (*fields, amount)
        if stamp in checked and checked[stamp] != values:
            raise ValueError("Conflicting candles at the same timestamp")
        checked[stamp] = values
    return [(stamp, *data) for stamp, data in sorted(checked.items())]


def write_rows(db, dataset, candles):
    if not candles:
        return
    update = """ON CONFLICT (dataset, time) DO UPDATE SET open=excluded.open, high=excluded.high,
        low=excluded.low, close=excluded.close, volume=excluded.volume"""
    if len(candles) >= 1000:
        # Stream large imports through DuckDB's typed scanner instead of binding six huge arrays.
        with NamedTemporaryFile(mode="w", newline="", suffix=".csv") as staging:
            csv.writer(staging).writerows(candles)
            staging.flush()
            db.execute("""INSERT INTO candles SELECT ?, time, open, high, low, close, volume
                FROM read_csv(?, header=false, auto_detect=false, delim=',',
                    columns={'time':'BIGINT','open':'DOUBLE','high':'DOUBLE','low':'DOUBLE','close':'DOUBLE','volume':'DOUBLE'})
                """ + update, [dataset, staging.name])
    else:
        db.execute("""INSERT INTO candles SELECT ?, unnest(?::BIGINT[]), unnest(?::DOUBLE[]), unnest(?::DOUBLE[]),
            unnest(?::DOUBLE[]), unnest(?::DOUBLE[]), unnest(?::DOUBLE[]) """ + update, [dataset, *zip(*candles)])
    db.execute("UPDATE datasets SET updated_at=current_timestamp WHERE id=?", [dataset])


def set_dataset(db, identifier, symbol, name, provider, asset_class, quote, interval, contract=None, step=None):
    db.execute("""
        INSERT INTO datasets(id,symbol,name,provider,asset_class,quote_currency,interval,contract_size,lot_step)
        VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT (id) DO NOTHING
        """, [identifier, symbol, name, provider, asset_class, quote, interval, contract, step])


def snapshot(db, dataset, start, end):
    # One partitioned, compressed snapshot per UTC month, replaced atomically on updates.
    root = market_dir() / "parquet" / dataset
    observed = db.execute("""SELECT DISTINCT date_trunc('month', to_timestamp(time) AT TIME ZONE 'UTC')::DATE
        FROM candles WHERE dataset=? AND time>=? AND time<? ORDER BY 1""", [dataset, start, end]).fetchall()
    for (month,) in observed:
        next_month = (month.replace(day=28) + timedelta(days=4)).replace(day=1)
        lower, upper = midnight(month), midnight(next_month)
        partition = root / str(month.year) / f"{month.month:02}"
        partition.mkdir(parents=True, exist_ok=True)
        temp = partition / "updated.parquet"
        # The pathname is generated on the server and SQL-escaped before COPY.
        target = str(temp).replace("'", "''")
        db.execute(f"""COPY (SELECT {COLUMNS} FROM candles WHERE dataset=? AND time>=? AND time<? ORDER BY time)
            TO '{target}' (FORMAT PARQUET, COMPRESSION ZSTD)""", [dataset, lower, upper])
        temp.replace(partition / "candles.parquet")


def midnight(value):
    return int(datetime.combine(value, datetime.min.time(), timezone.utc).timestamp())


def browser_origin(request):
    origin = request.headers.get("origin")
    if request.headers.get("sec-fetch-site") == "cross-site" or (origin and urlsplit(origin).hostname not in ("localhost", "127.0.0.1", "::1")):
        raise HTTPException(403, "Cross-site requests cannot modify local datasets")


def dataset_row(db, dataset):
    result = records(db, "SELECT * FROM datasets WHERE id=?", [dataset])
    if not result:
        raise HTTPException(404, "Dataset unavailable")
    return result[0]


@router.get("/catalog")
def catalog(q: str = Query("", max_length=120), provider: str = "coinbase", offset: int = Query(0, ge=0), limit: int = Query(30, ge=1, le=100)):
    adapter = PROVIDERS.get(provider)
    if not adapter:
        raise HTTPException(404, "Unknown provider")
    try:
        products = adapter.discover()
    except Exception:
        raise HTTPException(502, "Provider catalog is unavailable. Saved datasets and imports remain available.") from None
    term = q.casefold().strip()
    matches = [item for item in products if term in " ".join((item["symbol"], item["name"], item["exchange"])).casefold()]
    matches.sort(key=lambda item: (not item["symbol"].casefold().startswith(term), item["symbol"]))
    return {"total": len(matches), "instruments": matches[offset:offset + limit]}


@router.get("/datasets")
def datasets():
    with database() as db:
        items = records(db, """
            SELECT d.*, count(c.time) AS candle_count, min(c.time) AS earliest, max(c.time) AS latest
            FROM datasets d LEFT JOIN candles c ON d.id=c.dataset GROUP BY ALL ORDER BY d.updated_at DESC
            """)
    for item in items:
        path = market_dir() / "parquet" / item["id"]
        item["parquet_bytes"] = sum(file.stat().st_size for file in path.rglob("candles.parquet"))
        expected = 0 if item["earliest"] is None else (item["latest"] - item["earliest"]) // item["interval"] + 1
        item["unobserved_buckets"] = max(0, expected - item["candle_count"]) if item["asset_class"] == "Crypto spot" and item["provider"] in {"coinbase", "bitstamp", "bitstamp-archive"} else None
    return items


@router.get("/datasets/{dataset}/candles")
def range_candles(dataset: str, start: int | None = None, after: int | None = None, before: int | None = None,
                  limit: int = Query(2500, ge=1, le=3000)):
    if sum(item is not None for item in (start, after, before)) > 1:
        raise HTTPException(422, "Use one time boundary")
    with database() as db:
        meta = dataset_row(db, dataset)
        reverse = before is not None or (start is None and after is None)
        comparison, edge = ("<", before) if before is not None else (">", after) if after is not None else (">=", start)
        where = f" AND time {comparison} ?" if edge is not None else ""
        order = "DESC" if reverse else "ASC"
        rows = records(db, f"SELECT {COLUMNS} FROM candles WHERE dataset=?{where} ORDER BY time {order} LIMIT ?",
                       [dataset, *([edge] if edge is not None else []), limit + 1])
        trimmed = rows[:limit][::-1] if reverse else rows[:limit]
        if trimmed:
            earlier, later = db.execute("""
                SELECT EXISTS(SELECT 1 FROM candles WHERE dataset=? AND time<?),
                EXISTS(SELECT 1 FROM candles WHERE dataset=? AND time>?)
                """, [dataset, trimmed[0]["time"], dataset, trimmed[-1]["time"]]).fetchone()
        else:
            earlier, later = False, False
    return {"dataset": meta, "candles": trimmed, "has_before": earlier, "has_after": later}


class Download(BaseModel):
    provider: str = Field(max_length=30)
    symbol: str = Field(pattern=r"^[A-Z0-9-]{2,30}$")
    interval: int
    start: date
    end: date


def drain_queue():
    if not WORKER_LOCK.acquire(blocking=False):
        return
    try:
        while True:
            with database() as db:
                waiting = records(db, "SELECT * FROM download_jobs WHERE status='queued' ORDER BY created LIMIT 1")
                if not waiting:
                    # Release while holding the DB lock so enqueue cannot race with an idle worker.
                    WORKER_LOCK.release()
                    return
                job = waiting[0]
                db.execute("UPDATE download_jobs SET status='running' WHERE id=?", [job["id"]])
            run_download(job)
    except BaseException:
        WORKER_LOCK.release()
        raise


def run_download(job):
    job_id = job["id"]
    dataset = job["dataset"]
    with database() as db:
        metadata = dataset_row(db, dataset)
    adapter = PROVIDERS[metadata["provider"]]
    interval = metadata["interval"]
    cursor = job["cursor"]
    try:
        while cursor < job["end_time"]:
            end = min(job["end_time"], cursor + interval * adapter.page_size)
            page = checked_rows(adapter.candles(metadata["symbol"], cursor, end, interval), interval)
            with database() as db:
                if db.execute("SELECT status FROM download_jobs WHERE id=?", [job_id]).fetchone()[0] != "running":
                    return
                db.begin()
                write_rows(db, dataset, page)
                db.execute("UPDATE download_jobs SET cursor=? WHERE id=?", [end, job_id])
                db.commit()
            cursor = end
            sleep(0.22)
        with database() as db:
            if db.execute("SELECT status FROM download_jobs WHERE id=?", [job_id]).fetchone()[0] != "running":
                return
            snapshot(db, dataset, job["start_time"], job["end_time"])
            db.execute("UPDATE download_jobs SET status='complete' WHERE id=?", [job_id])
    except Exception:
        with database() as db:
            db.execute("""UPDATE download_jobs SET status='failed', error=?
                WHERE id=? AND status='running'""", ["Provider or storage error. Resume to retry the unfinished range.", job_id])


def recover_downloads():
    with database() as db:
        db.execute("UPDATE download_jobs SET status='paused' WHERE status IN ('running','queued')")


@router.post("/jobs", status_code=202)
def request_download(body: Download, request: Request, tasks: BackgroundTasks):
    browser_origin(request)
    adapter = PROVIDERS.get(body.provider)
    start, end = midnight(body.start), midnight(body.end)
    current = midnight(datetime.now(timezone.utc).date())
    if not adapter or body.interval not in adapter.intervals or end <= start or end > current or (end - start) // body.interval > MAX_DOWNLOAD_BUCKETS:
        raise HTTPException(422, "Use a supported timeframe and a completed UTC range of at most 120,000 buckets")
    try:
        instrument = next((item for item in adapter.discover() if item["symbol"] == body.symbol), None)
    except Exception:
        raise HTTPException(502, "Provider catalog unavailable") from None
    if not instrument:
        raise HTTPException(404, "Instrument not found in provider catalog")
    identifier = f"{body.provider}-{body.symbol}-{body.interval}"
    with database() as db:
        if db.execute("SELECT count(*) FROM download_jobs WHERE status IN ('queued','running')").fetchone()[0] >= 8:
            raise HTTPException(429, "Download queue is full")
        if db.execute("SELECT 1 FROM download_jobs WHERE dataset=? AND status IN ('queued','running')", [identifier]).fetchone():
            raise HTTPException(409, "This dataset already has a download in progress")
        set_dataset(db, identifier, body.symbol, instrument["name"], body.provider, instrument["asset_class"],
                    instrument["quote_currency"], body.interval, instrument.get("contract_size"), instrument.get("lot_step"))
        job = uuid4().hex
        db.execute("INSERT INTO download_jobs(id,dataset,start_time,end_time,cursor,status) VALUES (?,?,?,?,?,'queued')",
                   [job, identifier, start, end, start])
    tasks.add_task(drain_queue)
    return {"id": job}


@router.get("/jobs")
def jobs():
    with database() as db:
        return records(db, "SELECT * FROM download_jobs ORDER BY created DESC LIMIT 40")


@router.post("/jobs/{job}/{action}")
def change_job(job: str, action: str, request: Request, tasks: BackgroundTasks):
    browser_origin(request)
    if action not in ("pause", "resume"):
        raise HTTPException(404, "Unknown action")
    with database() as db:
        row = db.execute("SELECT dataset,status FROM download_jobs WHERE id=?", [job]).fetchone()
        if not row:
            raise HTTPException(404, "Download unavailable")
        dataset, status = row
        if action == "pause" and status in ("queued", "running"):
            state = "paused"
        elif action == "resume" and status in ("paused", "failed"):
            if db.execute("SELECT 1 FROM download_jobs WHERE dataset=? AND status IN ('queued','running')", [dataset]).fetchone():
                raise HTTPException(409, "This dataset already has an active download")
            state = "queued"
        else:
            raise HTTPException(409, "Download cannot take that action")
        db.execute("UPDATE download_jobs SET status=?, error=NULL WHERE id=?", [state, job])
    if action == "resume":
        tasks.add_task(drain_queue)
    return {"status": state}


def read_upload(content, format_name, interval):
    if format_name == "parquet":
        with TemporaryDirectory() as directory:
            path = Path(directory) / "data.parquet"
            path.write_bytes(content)
            with duckdb.connect(config={"threads": 2, "memory_limit": "256MB"}) as db:
                relation = db.read_parquet(str(path))
                if not set(COLUMNS.split(",")[:5]).issubset(relation.columns):
                    raise ValueError("Parquet requires time,open,high,low,close")
                columns = COLUMNS if "volume" in relation.columns else COLUMNS.replace("volume", "NULL AS volume")
                rows = relation.project(columns).limit(MAX_ROWS + 1).fetchall()
    elif format_name == "histdata":
        if interval != 60:
            raise ValueError("HistData Generic ASCII uses one-minute candles")
        standard_eastern = timezone(-timedelta(hours=5))
        rows = []
        for row in csv.reader(io.StringIO(content.decode("utf-8-sig")), delimiter=";"):
            if not row:
                continue
            stamp, opening, high, low, closing, _volume = row
            timestamp = datetime.strptime(stamp, "%Y%m%d %H%M%S").replace(tzinfo=standard_eastern)
            rows.append((int(timestamp.timestamp()), opening, high, low, closing, None))
            if len(rows) > MAX_ROWS:
                break
    else:
        reader = csv.DictReader(io.StringIO(content.decode("utf-8-sig")))
        if reader.fieldnames not in [COLUMNS.split(",")[:5], COLUMNS.split(",")]:
            raise ValueError("CSV requires time,open,high,low,close with optional volume")
        rows = []
        for row in reader:
            if None in row:
                raise ValueError("Unexpected extra CSV column")
            raw = row["time"]
            stamp = datetime.fromisoformat(raw)
            if stamp.utcoffset() != timedelta() or stamp.microsecond:
                raise ValueError("CSV requires UTC timestamps on whole seconds")
            rows.append((int(stamp.timestamp()), row["open"], row["high"], row["low"], row["close"], row.get("volume")))
            if len(rows) > MAX_ROWS:
                break
    if not 2 <= len(rows) <= MAX_ROWS:
        raise ValueError("Import between 2 and 200,000 source rows")
    result = checked_rows(rows, interval)
    if len(result) < 2:
        raise ValueError("At least two unique candles are required")
    return result, len(rows) - len(result)


def store_upload(content, format_name, interval, symbol, asset_class, quote, contract, step, source):
    try:
        candles, duplicates = read_upload(content, format_name, interval)
    except (ValueError, TypeError, OverflowError, duckdb.Error, UnicodeError):
        raise HTTPException(422, "Invalid historical file. Check UTC timestamps, timeframe alignment, OHLC, volume and duplicates.") from None
    identifier = "local-" + uuid4().hex
    with database() as db:
        db.begin()
        set_dataset(db, identifier, symbol, symbol, source, asset_class, quote, interval, contract, step)
        write_rows(db, identifier, candles)
        snapshot(db, identifier, candles[0][0], candles[-1][0] + interval)
        db.commit()
    return {"id": identifier, "candles": len(candles), "duplicate_rows": duplicates}


@router.post("/import", status_code=201)
async def import_dataset(
    request: Request,
    symbol: Annotated[str, Query(pattern=r"^[A-Za-z0-9._/ -]{1,40}$")],
    interval: Annotated[int, Query(ge=1, le=86400)],
    format_name: str = "csv",
    source: str = "local",
    asset_class: Annotated[str, Query(min_length=1, max_length=40)] = "Other",
    quote: Annotated[str | None, Query(pattern=r"^[A-Z0-9]{1,8}$")] = None,
    contract: Annotated[float | None, Query(gt=0, le=1e12)] = None,
    step: Annotated[float | None, Query(gt=0, le=1e6)] = None,
):
    browser_origin(request)
    if format_name not in ("csv", "parquet", "histdata") or source not in ("local", "mt5-file", "dukascopy-file", "histdata-file") or not symbol.strip():
        raise HTTPException(422, "Choose a supported file format and source")
    if format_name == "histdata":
        source = "histdata-file"
    content = bytearray()
    async for chunk in request.stream():
        if len(content) + len(chunk) > MAX_UPLOAD:
            raise HTTPException(413, "Import limit is 16 MB")
        content.extend(chunk)
    return await run_in_threadpool(store_upload, content, format_name, interval, symbol.strip(), asset_class, quote, contract, step, source)


@router.get("/datasets/{dataset}/export")
def export_dataset(dataset: str, start: int, end: int, format_name: str = "csv"):
    if not 0 < start < end <= 253402300799 or format_name not in ("csv", "parquet"):
        raise HTTPException(422, "Use valid UTC range and CSV or Parquet")
    with database() as db, TemporaryDirectory() as directory:
        dataset_row(db, dataset)
        row_count = db.execute("SELECT count(*) FROM candles WHERE dataset=? AND time>=? AND time<?", [dataset, start, end]).fetchone()[0]
        if row_count > MAX_ROWS:
            raise HTTPException(413, "Export a range with at most 200,000 candles")
        path = Path(directory) / ("candles." + format_name)
        target = str(path).replace("'", "''")
        columns = COLUMNS if format_name == "parquet" else COLUMNS.replace("time,", """strftime(to_timestamp(time) AT TIME ZONE 'UTC','%Y-%m-%dT%H:%M:%SZ') AS time,""")
        options = "FORMAT PARQUET, COMPRESSION ZSTD" if format_name == "parquet" else "FORMAT CSV, HEADER true"
        db.execute(f"COPY (SELECT {columns} FROM candles WHERE dataset=? AND time>=? AND time<? ORDER BY time) TO '{target}' ({options})",
                   [dataset, start, end])
        content = path.read_bytes()
    return Response(content, media_type="application/octet-stream", headers={"Content-Disposition": f'attachment; filename="{dataset}.{format_name}"'})


@router.delete("/datasets/{dataset}")
def remove_dataset(dataset: str, request: Request):
    browser_origin(request)
    with database() as db:
        dataset_row(db, dataset)
        if db.execute("SELECT 1 FROM download_jobs WHERE dataset=? AND status IN ('queued','running')", [dataset]).fetchone():
            raise HTTPException(409, "Pause the download before deleting this dataset")
        db.begin()
        for table, column in (("candles", "dataset"), ("download_jobs", "dataset"), ("market_watches", "dataset"), ("datasets", "id")):
            db.execute(f"DELETE FROM {table} WHERE {column}=?", [dataset])
        db.commit()
        path = market_dir() / "parquet" / dataset
        if path.is_dir():
            import shutil
            shutil.rmtree(path)
    return {"deleted": True}
