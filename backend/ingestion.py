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

router = APIRouter(prefix="/api/connector")
Ticket = Annotated[str, Field(pattern=r"^(0|[1-9][0-9]{0,19})$")]


class Deal(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    deal_ticket: Annotated[str, Field(pattern=r"^[1-9][0-9]{0,19}$")]
    order_ticket: Ticket
    position_identifier: Ticket
    broker_time_msc: Annotated[int, Field(gt=0, le=9_223_372_036_854_775_807)]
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


class Batch(BaseModel):
    model_config = ConfigDict(extra="forbid")
    broker_login: Ticket
    broker_server: Annotated[str, Field(min_length=1, max_length=120)]
    currency: Annotated[str, Field(pattern=r"^[A-Z]{3}$")]
    deals: Annotated[list[Deal], Field(max_length=100)]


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
                ON CONFLICT (account_id, deal_ticket) DO NOTHING
                """, [
                    (account_id, int(deal.deal_ticket), int(deal.order_ticket), int(deal.position_identifier),
                     deal.broker_time_msc, Jsonb(deal.model_dump()))
                    for deal in batch.deals
                ])
            inserted = cursor.rowcount if batch.deals else 0
            cursor.execute("UPDATE connector.credentials SET last_seen_at = now() WHERE account_id = %s", (account_id,))
            return {"accepted": len(batch.deals), "inserted": inserted}


async def parse_batch(request):
    body = bytearray()
    async for chunk in request.stream():
        if len(chunk) + len(body) > 96 * 1024:
            raise HTTPException(413, "Connector batch is too large")
        body.extend(chunk)
    try:
        return Batch.model_validate(json.loads(body))
    except (ValueError, ValidationError):
        raise HTTPException(422, "Invalid deal batch") from None


@router.post("/deals")
async def deals(request: Request, authorization: Annotated[str | None, Header()] = None):
    from starlette.concurrency import run_in_threadpool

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
