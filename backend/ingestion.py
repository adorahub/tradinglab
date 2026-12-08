"""Accept raw deal history without reconstructing or executing trades."""

import hashlib
import json
import os
import re
from typing import Annotated

import psycopg
from fastapi import APIRouter, Header, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from psycopg.types.json import Jsonb

from .connection_security import secure_transport

router = APIRouter(prefix="/api/connector")
Ticket = Annotated[str, Field(pattern=r"^(0|[1-9][0-9]{0,19})$")]


class Deal(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    deal_ticket: Annotated[str, Field(pattern=r"^[1-9][0-9]{0,19}$")]
    order_ticket: Ticket
    position_identifier: Ticket
    broker_time_msc: Annotated[int, Field(gt=0, le=253402300799999)]
    symbol: Annotated[str, Field(max_length=80)]
    deal_type: Annotated[int, Field(ge=0, le=1000)]
    entry: Annotated[int, Field(ge=0, le=1000)]
    reason: Annotated[int, Field(ge=0, le=1000)]
    price: float
    volume: Annotated[float, Field(ge=0)]
    profit: float
    commission: float
    swap: float
    fee: float
    stop_loss: float | None = None
    take_profit: float | None = None
    order_kind: Annotated[int, Field(ge=0, le=1000)] | None = None
    order_placed_msc: Annotated[int, Field(gt=0, le=253402300799999)] | None = None
    order_done_msc: Annotated[int, Field(gt=0, le=253402300799999)] | None = None


class Position(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    ticket: Ticket
    identifier: Ticket
    symbol: Annotated[str, Field(min_length=1, max_length=80)]
    kind: Annotated[int, Field(ge=0, le=1000)]
    volume: Annotated[float, Field(gt=0)]
    opened_msc: Annotated[int, Field(gt=0, le=253402300799999)]
    updated_msc: Annotated[int, Field(gt=0, le=253402300799999)] | None = None
    entry_price: float
    current_price: float
    stop_loss: float | None = None
    take_profit: float | None = None
    profit: float
    swap: float


class PendingOrder(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    ticket: Ticket
    symbol: Annotated[str, Field(min_length=1, max_length=80)]
    kind: Annotated[int, Field(ge=0, le=1000)]
    volume: Annotated[float, Field(ge=0)]
    placed_msc: Annotated[int, Field(gt=0, le=253402300799999)]
    price: float
    stop_limit_price: float | None = None
    stop_loss: float | None = None
    take_profit: float | None = None


class Snapshot(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    balance: float
    equity: float
    floating: float
    positions: Annotated[list[Position], Field(max_length=150)]
    orders: Annotated[list[PendingOrder], Field(max_length=150)]
    positions_complete: bool = True
    orders_complete: bool = True


class Progress(BaseModel):
    model_config = ConfigDict(extra="forbid")
    generation: Annotated[int, Field(ge=0, le=9007199254740991)]
    received: Annotated[int, Field(ge=0, le=100_000_000)]
    total: Annotated[int, Field(ge=0, le=100_000_000)]
    scan_id: Annotated[int, Field(gt=0, le=9007199254740991)] | None = None
    history_from: Annotated[int, Field(gt=0, le=253402300799)]
    error: Annotated[str, Field(max_length=120)] | None = None


class Batch(BaseModel):
    model_config = ConfigDict(extra="forbid")
    broker_login: Ticket
    broker_server: Annotated[str, Field(min_length=1, max_length=120)]
    currency: Annotated[str, Field(pattern=r"^[A-Z]{3}$")]
    deals: Annotated[list[Deal], Field(max_length=100)]
    snapshot: Snapshot | None = None
    progress: Progress | None = None


def ingest_batch(dsn, digest, batch):
    with psycopg.connect(dsn, connect_timeout=5) as db:
        with db.cursor() as cursor:
            cursor.execute("""
                SELECT c.account_id FROM connector.credentials c
                JOIN public.trading_accounts a ON a.id = c.account_id
                WHERE c.token_digest = %s AND c.revoked_at IS NULL
                  AND c.broker_login = %s AND c.broker_server = %s AND a.currency = %s
                FOR UPDATE OF c
                """, (digest, batch.broker_login, batch.broker_server, batch.currency))
            account = cursor.fetchone()
            if not account:
                raise HTTPException(401, "Connector credentials rejected")
            account_id = account[0]
            cursor.executemany("""
                INSERT INTO connector.deals
                    (account_id, deal_ticket, order_ticket, position_identifier, broker_time_msc, data)
                VALUES (%s, %s, %s, %s, %s, %s)
                ON CONFLICT (account_id, deal_ticket) DO UPDATE SET
                    order_ticket=excluded.order_ticket, position_identifier=excluded.position_identifier,
                    broker_time_msc=excluded.broker_time_msc,
                    data=connector.deals.data || jsonb_strip_nulls(excluded.data)
                WHERE connector.deals.data IS DISTINCT FROM (connector.deals.data || jsonb_strip_nulls(excluded.data))
                """, [
                    (account_id, int(deal.deal_ticket), int(deal.order_ticket), int(deal.position_identifier),
                     deal.broker_time_msc, Jsonb(deal.model_dump(exclude_none=True)))
                    for deal in batch.deals
                ])
            inserted = cursor.rowcount if batch.deals else 0
            cursor.execute("UPDATE connector.credentials SET last_seen_at = now() WHERE account_id = %s", (account_id,))
            result = {"accepted": len(batch.deals), "inserted": inserted}
            if batch.snapshot is not None or batch.progress is not None:
                result["sync_request"] = update_sync(cursor, account_id, batch)
            return result


def update_sync(cursor, account_id, batch):
    cursor.execute("INSERT INTO connector.sync_state(account_id) VALUES (%s) ON CONFLICT DO NOTHING", (account_id,))
    cursor.execute("SELECT requested, snapshot FROM connector.sync_state WHERE account_id=%s FOR UPDATE", (account_id,))
    requested, previous = cursor.fetchone()
    if batch.snapshot is not None:
        snapshot = batch.snapshot.model_dump()
        old_positions = {position["identifier"]: position for position in (previous or {}).get("positions", [])}
        events = []
        for position in snapshot["positions"]:
            old = old_positions.get(position["identifier"])
            if old is None or old.get("ticket") != position["ticket"] or old.get("kind") != position["kind"]:
                continue
            fields = ("stop_loss", "take_profit")
            before = {field: old.get(field) for field in fields}
            after = {field: position.get(field) for field in fields}
            if before != after:
                events.append((account_id, position["identifier"], Jsonb(before), Jsonb(after)))
        if events:
            cursor.executemany("""INSERT INTO connector.position_updates(account_id,position_id,before_levels,after_levels)
                VALUES (%s,%s,%s,%s)""", events)
        cursor.execute("UPDATE connector.sync_state SET snapshot=%s,snapshot_at=now() WHERE account_id=%s",
                       (Jsonb(snapshot), account_id))
    progress = batch.progress
    if progress is not None and progress.generation == requested and progress.received <= progress.total:
        complete = progress.error is None and progress.received == progress.total
        cursor.execute("""UPDATE connector.sync_state SET acknowledged=%s,received=%s,total=%s,history_from=%s,
            error=%s,last_history_at=CASE WHEN %s AND (last_history_at IS NULL OR scan_id IS DISTINCT FROM %s
                OR acknowledged IS DISTINCT FROM %s OR received IS DISTINCT FROM total) THEN now() ELSE last_history_at END,
            scan_id=%s WHERE account_id=%s""",
                       (progress.generation, progress.received, progress.total, progress.history_from,
                        progress.error, complete, progress.scan_id, progress.generation, progress.scan_id, account_id))
    return requested


async def parse_batch(request):
    body = bytearray()
    async for chunk in request.stream():
        if len(chunk) + len(body) > 256 * 1024:
            raise HTTPException(413, "Connector batch is too large")
        body.extend(chunk)
    try:
        return Batch.model_validate(json.loads(body))
    except (ValueError, ValidationError):
        raise HTTPException(422, "Invalid deal batch") from None


@router.post("/deals")
async def deals(request: Request, authorization: Annotated[str | None, Header()] = None):
    from starlette.concurrency import run_in_threadpool

    secure_transport(request)
    dsn = os.environ.get("DATABASE_URL")
    if not dsn:
        raise HTTPException(503, "Connector storage is unavailable")
    match = re.fullmatch(r"Bearer ([A-Za-z0-9_-]{43})", authorization or "")
    if not match:
        raise HTTPException(401, "Connector credentials rejected")
    digest = hashlib.sha256(match[1].encode()).digest()
    batch = await parse_batch(request)
    try:
        return await run_in_threadpool(ingest_batch, dsn, digest, batch)
    except psycopg.Error:
        raise HTTPException(503, "Connector storage is unavailable") from None
