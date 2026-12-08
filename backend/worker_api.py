"""Private HTTPS transport for EdgeAura-operated MT5 workers."""
import hashlib
import re
import secrets
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel, Field

from .accounts import connection
from .ingestion import parse_batch, persist_batch
from .hosted_secrets import worker_token

router = APIRouter(prefix="/api/worker/mt5")
LEASE_INTERVAL = "5 minutes"
TOKEN = re.compile(r"[A-Za-z0-9_-]{43}")


def digest(value):
    return hashlib.sha256(value.encode()).digest()


def authorize(request: Request, authorization: Annotated[str | None, Header()] = None):
    configured = worker_token()
    if request.url.scheme != "https":
        raise HTTPException(403, "HTTPS is required")
    if not configured:
        raise HTTPException(503, "Worker API is not configured")
    if not secrets.compare_digest(digest(authorization or ""), digest("Bearer " + configured)):
        raise HTTPException(401, "Worker credentials rejected")


Worker = Annotated[None, Depends(authorize)]


class Claim(BaseModel):
    worker_id: Annotated[str, Field(pattern=r"^[A-Za-z0-9_.-]{1,120}$")]


class Failure(BaseModel):
    code: Annotated[str, Field(pattern=r"^(login|permission|terminal|currency|unavailable)$")]


FAILURES = {
    "login": "Broker login rejected. Reconnect with the correct investor password.",
    "permission": "Trading access detected. Reconnect with a read-only investor password.",
    "terminal": "The worker could not verify a read-only MT5 terminal session.",
    "currency": "The broker account currency differs from setup.",
    "unavailable": "The worker could not complete this synchronization.",
}


@router.post("/claim")
def claim(body: Claim, worker: Worker):
    lease = secrets.token_urlsafe(32)
    with connection() as db:
        db.execute("""INSERT INTO connector.hosted_mt5_workers(worker_id,last_seen_at) VALUES (%s,now())
            ON CONFLICT (worker_id) DO UPDATE SET last_seen_at=excluded.last_seen_at""", (body.worker_id,))
        row = db.execute("""WITH candidate AS (
                SELECT h.account_id
                FROM connector.hosted_mt5 h JOIN connector.credentials c USING(account_id)
                WHERE h.encrypted_password IS NOT NULL AND c.revoked_at IS NULL AND h.next_poll<=now()
                  AND (h.lease_expires_at IS NULL OR h.lease_expires_at<=now())
                ORDER BY h.next_poll,h.account_id FOR UPDATE OF h SKIP LOCKED LIMIT 1
            )
            UPDATE connector.hosted_mt5 h
            SET lease_digest=%s,lease_expires_at=now()+%s::interval,next_poll=now()+interval '30 seconds'
            FROM candidate q, connector.credentials c, connector.sync_state s, public.trading_accounts a
            WHERE h.account_id=q.account_id AND c.account_id=h.account_id AND s.account_id=h.account_id AND a.id=h.account_id
            RETURNING h.encrypted_password,c.broker_login,c.broker_server,a.currency,s.requested""",
            (digest(lease), LEASE_INTERVAL)).fetchone()
    if not row:
        return {"job": None}
    row["encrypted_password"] = bytes(row["encrypted_password"]).decode("ascii")
    return {"job": {**row, "lease": lease}}


def lock_lease(db, lease):
    if not TOKEN.fullmatch(lease or ""):
        raise HTTPException(401, "Invalid sync lease")
    key = digest(lease)
    # Lock credentials before hosted state, matching account revocation.
    row = db.execute("""SELECT h.account_id,c.broker_login,c.broker_server,a.currency,s.requested
        FROM connector.hosted_mt5 h JOIN connector.credentials c USING(account_id)
        JOIN public.trading_accounts a ON a.id=h.account_id JOIN connector.sync_state s USING(account_id)
        WHERE h.lease_digest=%s AND h.lease_expires_at>now() AND c.revoked_at IS NULL
        FOR UPDATE OF c""", (key,)).fetchone()
    if row and db.execute("""SELECT 1 FROM connector.hosted_mt5 WHERE account_id=%s
        AND lease_digest=%s AND lease_expires_at>now() AND encrypted_password IS NOT NULL FOR UPDATE""",
        (row["account_id"], key)).fetchone():
        return row
    raise HTTPException(409, "Sync lease expired or revoked")


def receive_batch(lease, batch):
    with connection() as db:
        row = lock_lease(db, lease)
        if (batch.broker_login, batch.broker_server, batch.currency) != (row["broker_login"], row["broker_server"], row["currency"]):
            raise HTTPException(409, "Batch does not match the leased account")
        if batch.progress is None or batch.progress.generation != row["requested"]:
            return {"sync_request": row["requested"]}
        from psycopg.rows import tuple_row

        with db.cursor(row_factory=tuple_row) as cursor:
            result = persist_batch(cursor, row["account_id"], batch)
        db.execute("UPDATE connector.hosted_mt5 SET lease_expires_at=now()+%s::interval WHERE account_id=%s",
                   (LEASE_INTERVAL, row["account_id"]))
        return result


@router.post("/batch")
async def submit_batch(request: Request, worker: Worker, x_sync_lease: Annotated[str | None, Header()] = None):
    from starlette.concurrency import run_in_threadpool

    return await run_in_threadpool(receive_batch, x_sync_lease, await parse_batch(request))


@router.post("/finish")
def finish(worker: Worker, x_sync_lease: Annotated[str | None, Header()] = None, failure: Failure | None = None):
    with connection() as db:
        row = lock_lease(db, x_sync_lease)
        account_id = row["account_id"]
        if failure:
            db.execute("UPDATE connector.sync_state SET error=%s WHERE account_id=%s", (FAILURES[failure.code], account_id))
            if failure.code in {"login", "permission"}:
                db.execute("UPDATE connector.hosted_mt5 SET encrypted_password=NULL WHERE account_id=%s", (account_id,))
        db.execute("""UPDATE connector.hosted_mt5 SET lease_digest=NULL,lease_expires_at=NULL WHERE account_id=%s""", (account_id,))
    return {"ok": True}
