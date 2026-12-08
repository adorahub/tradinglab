"""Authenticated owner-scoped MT5 management. This service never routes trade orders."""

import hashlib
import os
import secrets
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Annotated, Literal
from uuid import UUID

import httpx
import psycopg
from fastapi import APIRouter, Depends, Header, HTTPException, Request
from fastapi.responses import FileResponse
from psycopg.rows import dict_row
from pydantic import BaseModel, Field, SecretStr, StringConstraints

from .connection_security import secure_transport
from .hosted_secrets import hosted_cipher, worker_token
from .ingestion import Deal
from .reconstruction import reconstruct

router = APIRouter(prefix="/api/accounts")
Nick = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
Category = Literal["personal", "demo", "challenge", "funded"]


class PairAccount(BaseModel):
    label: Nick
    category: Category
    broker: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
    broker_login: Annotated[str, Field(pattern=r"^[1-9][0-9]{0,19}$")]
    broker_server: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
    currency: Annotated[str, Field(pattern=r"^[A-Z]{3}$")]


class HostedAccount(PairAccount):
    investor_password: SecretStr = Field(min_length=1, max_length=256)


class HostedReconnect(BaseModel):
    investor_password: SecretStr = Field(min_length=1, max_length=256)


class Rename(BaseModel):
    label: Nick


def user_id(request: Request, authorization: Annotated[str | None, Header()] = None) -> UUID:
    secure_transport(request)
    url = os.environ.get("EDGEAURA_SUPABASE_URL", "").rstrip("/")
    api_key = os.environ.get("EDGEAURA_SUPABASE_PUBLISHABLE_KEY")
    if not url.startswith("https://") or not api_key:
        raise HTTPException(503, "Account authentication is not configured")
    if not authorization or not authorization.startswith("Bearer ") or len(authorization) > 8192:
        raise HTTPException(401, "Sign in to EdgeAura")
    try:
        response = httpx.get(url + "/auth/v1/user", headers={"apikey": api_key, "Authorization": authorization}, timeout=6)
    except httpx.HTTPError:
        raise HTTPException(503, "Account authentication is temporarily unavailable") from None
    if response.status_code == 429 or response.status_code >= 500:
        raise HTTPException(503, "Account authentication is temporarily unavailable")
    if not response.is_success:
        raise HTTPException(401, "Your session is no longer valid")
    try:
        return UUID(response.json()["id"])
    except (ValueError, KeyError, TypeError):
        raise HTTPException(401, "Your session is no longer valid") from None


def connection():
    dsn = os.environ.get("DATABASE_URL")
    if not dsn:
        raise HTTPException(503, "Connector storage is not configured")
    return psycopg.connect(dsn, connect_timeout=5, row_factory=dict_row)


Owner = Annotated[UUID, Depends(user_id)]


def own(db, actor, identifier, lock=False):
    row = db.execute("SELECT id,label,category,broker,currency FROM public.trading_accounts WHERE user_id=%s AND id=%s"
                     + (" FOR UPDATE" if lock else ""), (actor, identifier)).fetchone()
    if not row:
        raise HTTPException(404, "Account not found")
    return row


def issue(db, identifier):
    token = secrets.token_urlsafe(32)
    db.execute("""UPDATE connector.credentials SET token_digest=%s, revoked_at=NULL, last_seen_at=NULL WHERE account_id=%s""",
               (hashlib.sha256(token.encode()).digest(), identifier))
    db.execute("""INSERT INTO connector.sync_state(account_id,requested) VALUES (%s,1)
        ON CONFLICT (account_id) DO UPDATE SET requested=connector.sync_state.requested+1,error=NULL""", (identifier,))
    return token


def pairing_response(token, identifier, request):
    configured = os.environ.get("EDGEAURA_CONNECTOR_URL", "").rstrip("/")
    endpoint = configured if configured.startswith("https://") else "/api/connector/deals"
    if os.environ.get("EDGEAURA_ALLOW_HTTP_LOOPBACK") == "1" and request.url.hostname in {"localhost", "127.0.0.1", "::1"} and not configured:
        endpoint = f"{request.url.scheme}://{request.url.netloc}/api/connector/deals"
    return {"id": identifier, "token": token, "endpoint": endpoint}


@router.get("/connector-source")
def connector_source():
    return FileResponse(Path(__file__).resolve().parents[1] / "connector" / "TradeLabMonitor.mq5",
                        media_type="application/octet-stream", filename="EdgeAuraMonitor.mq5")


@router.post("", status_code=201)
def create_account(body: PairAccount, request: Request, actor: Owner):
    with connection() as db:
        identifier = db.execute("""INSERT INTO public.trading_accounts(user_id,label,category,broker,currency)
            VALUES (%s,%s,%s,%s,%s) RETURNING id""", (actor, body.label, body.category, body.broker, body.currency)).fetchone()["id"]
        db.execute("""INSERT INTO connector.credentials(account_id,token_digest,broker_login,broker_server)
            VALUES (%s,%s,%s,%s)""", (identifier, secrets.token_bytes(32), body.broker_login, body.broker_server))
        token = issue(db, identifier)
    return pairing_response(token, identifier, request)


@router.get("/platforms")
def available_platforms(actor: Owner, request: Request):
    return {"mt5_hosted": hosted_ready(request)}


def hosted_ready(request):
    if request.url.scheme != "https" or hosted_cipher() is None or worker_token() is None:
        return False
    with connection() as db:
        return db.execute("""SELECT 1 FROM connector.hosted_mt5_workers
            WHERE last_seen_at > now()-interval '90 seconds' LIMIT 1""").fetchone() is not None


def seal_password(request, password):
    cipher = hosted_cipher()
    if cipher is None or not hosted_ready(request):
        raise HTTPException(503, "Hosted MT5 requires HTTPS and an active Windows worker")
    return cipher.encrypt(password.get_secret_value().encode())


@router.post("/hosted-mt5", status_code=201)
def create_hosted_account(body: HostedAccount, request: Request, actor: Owner):
    encrypted = seal_password(request, body.investor_password)
    with connection() as db:
        identifier = db.execute("""INSERT INTO public.trading_accounts(user_id,label,category,broker,currency)
            VALUES (%s,%s,%s,%s,%s) RETURNING id""", (actor, body.label, body.category, body.broker, body.currency)).fetchone()["id"]
        db.execute("""INSERT INTO connector.credentials(account_id,token_digest,broker_login,broker_server)
            VALUES (%s,%s,%s,%s)""", (identifier, secrets.token_bytes(32), body.broker_login, body.broker_server))
        db.execute("INSERT INTO connector.hosted_mt5(account_id,encrypted_password) VALUES (%s,%s)", (identifier, encrypted))
        db.execute("INSERT INTO connector.sync_state(account_id,requested) VALUES (%s,1)", (identifier,))
    return {"id": identifier}


@router.post("/{identifier}/hosted-reconnect")
def reconnect_hosted_account(identifier: UUID, body: HostedReconnect, request: Request, actor: Owner):
    encrypted = seal_password(request, body.investor_password)
    with connection() as db:
        own(db, actor, identifier, lock=True)
        if not db.execute("SELECT 1 FROM connector.hosted_mt5 WHERE account_id=%s", (identifier,)).fetchone():
            raise HTTPException(404, "Hosted account not found")
        issue(db, identifier)
        db.execute("UPDATE connector.hosted_mt5 SET encrypted_password=%s,next_poll=now(),lease_digest=NULL,lease_expires_at=NULL WHERE account_id=%s", (encrypted, identifier))
    return {"ok": True}


def account_status(row):
    if not row["broker_login"]:
        return "unpaired"
    if row["revoked_at"]:
        return "disconnected"
    if row["error"] and row.get("hosted"):
        return "error"
    seen = row["last_seen_at"]
    if not seen:
        return "awaiting"
    if (datetime.now(timezone.utc) - seen).total_seconds() > 75:
        return "disconnected"
    if row["error"]:
        return "error"
    if row["requested"] != row["acknowledged"] or row["received"] != row["total"]:
        return "synchronizing"
    return "connected"


@router.get("")
def accounts(actor: Owner):
    with connection() as db:
        rows = db.execute("""
            SELECT a.id,a.label,a.category,a.broker,a.currency,c.broker_login,c.broker_server,c.revoked_at,c.last_seen_at,
                   s.requested,s.acknowledged,s.received,s.total,s.history_from,s.snapshot,s.snapshot_at,s.last_history_at,s.error,
                   h.account_id IS NOT NULL AS hosted, realized.net AS realized,
                   realized.commission, realized.swap, realized.fee
            FROM public.trading_accounts a
            LEFT JOIN connector.credentials c ON c.account_id=a.id
            LEFT JOIN connector.sync_state s ON s.account_id=a.id
            LEFT JOIN connector.hosted_mt5 h ON h.account_id=a.id
            LEFT JOIN LATERAL (
                SELECT sum((data->>'profit')::numeric + (data->>'swap')::numeric
                    + (data->>'commission')::numeric + (data->>'fee')::numeric)::float8 AS net,
                    sum((data->>'commission')::numeric)::float8 AS commission,
                    sum((data->>'swap')::numeric)::float8 AS swap,
                    sum((data->>'fee')::numeric)::float8 AS fee
                FROM connector.deals WHERE account_id=a.id AND (data->>'deal_type')::int IN (0,1)
            ) realized ON true
            WHERE a.user_id=%s ORDER BY a.created_at,a.id
            """, (actor,)).fetchall()
    for row in rows:
        row["status"] = account_status(row)
        if row["realized"] is not None:
            row["realized"] = float(row["realized"])
    return rows


@router.patch("/{identifier}")
def rename_account(identifier: UUID, body: Rename, actor: Owner):
    with connection() as db:
        result = db.execute("UPDATE public.trading_accounts SET label=%s WHERE id=%s AND user_id=%s",
                            (body.label, identifier, actor))
        if not result.rowcount:
            raise HTTPException(404, "Account not found")
    return {"label": body.label}


@router.post("/{identifier}/pair")
def pair_legacy_account(identifier: UUID, body: PairAccount, request: Request, actor: Owner):
    with connection() as db:
        own(db, actor, identifier, lock=True)
        if db.execute("SELECT 1 FROM connector.credentials WHERE account_id=%s", (identifier,)).fetchone():
            raise HTTPException(409, "Use token rotation for an already paired account")
        db.execute("""UPDATE public.trading_accounts SET label=%s,category=%s,broker=%s,currency=%s WHERE id=%s""",
                   (body.label, body.category, body.broker, body.currency, identifier))
        db.execute("""INSERT INTO connector.credentials(account_id,token_digest,broker_login,broker_server)
            VALUES (%s,%s,%s,%s)""", (identifier, secrets.token_bytes(32), body.broker_login, body.broker_server))
        token = issue(db, identifier)
    return pairing_response(token, identifier, request)


@router.post("/{identifier}/{action}")
def account_action(identifier: UUID, action: Literal["sync", "rotate", "disconnect"], request: Request, actor: Owner):
    with connection() as db:
        own(db, actor, identifier, lock=True)
        credentials = db.execute("SELECT revoked_at FROM connector.credentials WHERE account_id=%s FOR UPDATE", (identifier,)).fetchone()
        if not credentials:
            raise HTTPException(409, "This legacy account has no connector pairing")
        hosted = db.execute("SELECT 1 FROM connector.hosted_mt5 WHERE account_id=%s", (identifier,)).fetchone()
        if action == "disconnect":
            if hosted:
                db.execute("UPDATE connector.hosted_mt5 SET encrypted_password=NULL,lease_digest=NULL,lease_expires_at=NULL WHERE account_id=%s", (identifier,))
            db.execute("UPDATE connector.credentials SET revoked_at=now() WHERE account_id=%s", (identifier,))
        elif action == "rotate":
            if hosted:
                raise HTTPException(409, "Reconnect using your investor password")
            token = issue(db, identifier)
            return pairing_response(token, identifier, request)
        elif credentials["revoked_at"]:
            raise HTTPException(409, "Reconnect the account before requesting synchronization")
        else:
            if hosted:
                db.execute("UPDATE connector.hosted_mt5 SET next_poll=now() WHERE account_id=%s", (identifier,))
            db.execute("""INSERT INTO connector.sync_state(account_id,requested) VALUES (%s,1)
                ON CONFLICT (account_id) DO UPDATE SET requested=connector.sync_state.requested+1,error=NULL""", (identifier,))
    return {"ok": True}


@router.get("/{identifier}/journal")
def journal(identifier: UUID, actor: Owner):
    with connection() as db:
        account = own(db, actor, identifier)
        raw = db.execute("""SELECT data FROM connector.deals WHERE account_id=%s AND (data->>'deal_type')::int IN (0,1)
            ORDER BY broker_time_msc DESC,deal_ticket DESC LIMIT 100001""", (identifier,)).fetchall()
    by_position = defaultdict(list)
    truncated = len(raw) > 100000
    for row in raw[:100000]:
        deal = Deal.model_validate(row["data"])
        by_position[deal.position_identifier].append(deal)
    output = []
    incomplete = 0
    for fills in by_position.values():
        try:
            lifecycles = reconstruct(fills)
        except ValueError:
            incomplete += 1
            continue
        deals = {deal.deal_ticket: deal for deal in fills}
        for item in lifecycles:
            if item.closed_msc is None:
                continue
            entry = deals[item.deal_tickets[0]]
            exit_deal = deals[item.deal_tickets[-1]]
            output.append({
                "id": item.position_identifier + ":" + entry.deal_ticket,
                "position_id": item.position_identifier, "symbol": item.symbol, "direction": "Buy" if item.direction > 0 else "Sell",
                "opened_msc": item.opened_msc, "closed_msc": item.closed_msc,
                "placed_msc": entry.order_placed_msc, "order_done_msc": entry.order_done_msc, "order_kind": entry.order_kind,
                "first_pending_fill_msc": item.opened_msc if entry.order_kind in range(2, 8) else None,
                "holding_msc": item.closed_msc - item.opened_msc,
                "stop_loss": entry.stop_loss, "take_profit": entry.take_profit,
                "exit_stop_loss": exit_deal.stop_loss, "exit_take_profit": exit_deal.take_profit,
                "volume": float(item.entered_volume), "entry_price": float(item.entry_price), "exit_price": float(item.exit_price),
                "gross": float(item.profit), "net": float(item.net),
                "commission": float(item.commission), "swap": float(item.swap), "fee": float(item.fee),
                "partial_fills": len(item.exit_fills), "exit_fills": item.exit_fills, "exit_reason": exit_deal.reason,
            })
    output.sort(key=lambda item: item["closed_msc"], reverse=True)
    return {"account": account, "trades": output, "incomplete": incomplete, "truncated": truncated}


@router.get("/{identifier}/position-updates")
def position_updates(identifier: UUID, actor: Owner):
    with connection() as db:
        own(db, actor, identifier)
        return db.execute("""SELECT position_id,observed_at,before_levels,after_levels FROM connector.position_updates
            WHERE account_id=%s ORDER BY observed_at DESC LIMIT 100""", (identifier,)).fetchall()


@router.get("/{identifier}/activity")
def account_activity(identifier: UUID, actor: Owner, before: str | None = None):
    cursor = None
    if before is not None:
        try:
            t, ticket = before.split(":", 1)
            cursor = (int(t), int(ticket))
            if not 0 < cursor[0] <= 253402300799999 or not 0 < cursor[1] < 10**20:
                raise ValueError
        except ValueError:
            raise HTTPException(422, "Invalid activity cursor") from None
    with connection() as db:
        own(db, actor, identifier)
        rows = db.execute("""SELECT data FROM connector.deals WHERE account_id=%s"""
            + (" AND (broker_time_msc,deal_ticket) < (%s,%s)" if cursor else "")
            + " ORDER BY broker_time_msc DESC,deal_ticket DESC LIMIT 101", (identifier, *(cursor or ()))).fetchall()
    records = [row["data"] for row in rows[:100]]
    last = records[-1] if len(rows) > 100 else None
    return {"records": records, "next": f'{last["broker_time_msc"]}:{last["deal_ticket"]}' if last else None}
