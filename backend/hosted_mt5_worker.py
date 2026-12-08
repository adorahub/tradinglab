"""Run on a dedicated Windows MT5 host. Reads one account at a time."""
import os
import time
from datetime import datetime, timezone

import psycopg
from psycopg.rows import dict_row

from .hosted_secrets import hosted_cipher
from .ingestion import Batch, ingest_batch


def level(value):
    return value if value else None


def deal_record(deal, order):
    return {
        "deal_ticket": str(deal.ticket), "order_ticket": str(deal.order),
        "position_identifier": str(deal.position_id), "broker_time_msc": deal.time_msc,
        "symbol": deal.symbol, "deal_type": deal.type, "entry": deal.entry, "reason": deal.reason,
        "price": deal.price, "volume": deal.volume, "profit": deal.profit, "commission": deal.commission,
        "swap": deal.swap, "fee": deal.fee, "stop_loss": level(getattr(deal, "sl", None)),
        "take_profit": level(getattr(deal, "tp", None)), "order_kind": order.type if order else None,
        "order_placed_msc": level(order.time_setup_msc) if order else None,
        "order_done_msc": level(order.time_done_msc) if order else None,
    }


def snapshot_record(account, positions, orders):
    pending = [order for order in orders if 2 <= order.type <= 7]
    return {
        "balance": account.balance, "equity": account.equity, "floating": account.profit,
        "positions_complete": len(positions) <= 150, "orders_complete": len(pending) <= 150,
        "positions": [{
            "ticket": str(item.ticket), "identifier": str(item.identifier), "symbol": item.symbol,
            "kind": item.type, "volume": item.volume, "opened_msc": item.time_msc,
            "updated_msc": level(item.time_update_msc), "entry_price": item.price_open,
            "current_price": item.price_current, "stop_loss": level(item.sl), "take_profit": level(item.tp),
            "profit": item.profit, "swap": item.swap,
        } for item in positions[:150]],
        "orders": [{
            "ticket": str(item.ticket), "symbol": item.symbol, "kind": item.type,
            "volume": item.volume_current, "placed_msc": item.time_setup_msc, "price": item.price_open,
            "stop_limit_price": level(item.price_stoplimit), "stop_loss": level(item.sl),
            "take_profit": level(item.tp),
        } for item in pending[:150]],
    }


class PollError(Exception):
    """Safe message for the account owner."""


class CredentialRejected(PollError):
    """Clear credentials and wait for the owner to reconnect."""


def sync(mt5, dsn, config, cipher, start, terminal):
    try:
        password = cipher.decrypt(bytes(config["encrypted_password"])).decode()
        if not mt5.initialize(terminal, login=int(config["broker_login"]), server=config["broker_server"],
                              password=password, timeout=15000, portable=True):
            if mt5.last_error()[0] == -6:
                raise CredentialRejected("MT5 rejected the login. Reconnect with the correct investor password.")
            raise PollError("MT5 could not connect. Check the account server and worker availability.")
        account = mt5.account_info()
        if not account or str(account.login) != config["broker_login"] or account.server != config["broker_server"]:
            raise PollError("MT5 did not confirm the requested account and server.")
        if account.trade_allowed:
            raise CredentialRejected("Trading permissions detected. Reconnect with a read-only investor password.")
        if account.currency != config["currency"]:
            raise PollError("The reported account currency differs from the one entered at setup.")
        positions, orders = mt5.positions_get(), mt5.orders_get()
        now = datetime.now(timezone.utc)
        deals, history_orders = mt5.history_deals_get(start, now), mt5.history_orders_get(start, now)
        if any(item is None for item in (positions, orders, deals, history_orders)):
            raise PollError("MT5 could not read the account snapshot or history.")
        confirmed = mt5.account_info()
        if not confirmed or confirmed.login != account.login or confirmed.server != account.server:
            raise PollError("The active account changed during synchronization.")
        by_ticket = {order.ticket: order for order in history_orders}
        snapshot = snapshot_record(account, positions, orders)
        scan_id = time.time_ns() // 1_000_000
        for offset in range(0, max(len(deals), 1), 100):
            page = deals[offset:offset + 100]
            result = ingest_batch(dsn, bytes(config["token_digest"]), Batch(
                broker_login=config["broker_login"], broker_server=config["broker_server"], currency=config["currency"],
                deals=[deal_record(deal, by_ticket.get(deal.order)) for deal in page],
                snapshot=snapshot if offset == 0 else None,
                progress={"generation": config["requested"], "received": offset + len(page),
                          "total": len(deals), "history_from": int(start.timestamp()), "scan_id": scan_id},
            ))
            if result.get("sync_request") != config["requested"]:
                break
    finally:
        mt5.shutdown()


def advisory_lock(db, key, namespace, acquire=True):
    query = ("SELECT pg_try_advisory_lock(hashtextextended(%s,%s)) AS locked" if acquire else
             "SELECT pg_advisory_unlock(hashtextextended(%s,%s)) AS locked")
    return db.execute(query, (str(key), namespace)).fetchone()["locked"]


def claim_account(db):
    candidates = db.execute("""SELECT account_id FROM connector.hosted_mt5
        WHERE encrypted_password IS NOT NULL AND next_poll <= now()
        ORDER BY next_poll,account_id LIMIT 32""").fetchall()
    for row in candidates:
        identifier = row["account_id"]
        if not advisory_lock(db, identifier, 918057425):
            continue
        config = None
        try:
            config = db.execute("""WITH claimed AS (
                    UPDATE connector.hosted_mt5 SET next_poll=now()+interval '30 seconds'
                    WHERE account_id=%s AND encrypted_password IS NOT NULL AND next_poll <= now()
                    RETURNING account_id,encrypted_password
                )
                SELECT h.account_id,h.encrypted_password,c.token_digest,c.broker_login,c.broker_server,
                       a.currency,s.requested
                FROM claimed h
                JOIN connector.credentials c ON h.account_id=c.account_id
                JOIN public.trading_accounts a ON a.id=h.account_id
                JOIN connector.sync_state s ON s.account_id=h.account_id
                WHERE c.revoked_at IS NULL""", (identifier,)).fetchone()
        finally:
            if config is None:
                advisory_lock(db, identifier, 918057425, acquire=False)
        if config is not None:
            return config
    return None


def run(mt5, dsn, cipher, start, terminal, worker_id):
    # Keep this session open. PostgreSQL releases its locks if the worker exits.
    with psycopg.connect(dsn, autocommit=True, connect_timeout=5, row_factory=dict_row) as db:
        if not advisory_lock(db, worker_id, 918057424):
            raise SystemExit("This hosted MT5 worker ID is already running.")
        last_heartbeat = None
        while True:
            if last_heartbeat is None or time.monotonic() - last_heartbeat >= 15:
                db.execute("""INSERT INTO connector.hosted_mt5_workers(worker_id,last_seen_at) VALUES (%s,now())
                    ON CONFLICT (worker_id) DO UPDATE SET last_seen_at=excluded.last_seen_at""", (worker_id,))
                last_heartbeat = time.monotonic()
            config = claim_account(db)
            if not config:
                time.sleep(3)
                continue
            try:
                sync(mt5, dsn, config, cipher, start, terminal)
            except Exception as exc:
                message = str(exc) if isinstance(exc, PollError) else "The hosted MT5 worker could not read or save this account."
                if isinstance(exc, CredentialRejected):
                    db.execute("""UPDATE connector.hosted_mt5 h SET encrypted_password=NULL FROM connector.credentials c
                        WHERE h.account_id=%s AND c.account_id=h.account_id AND c.token_digest=%s
                        AND h.encrypted_password=%s""",
                               (config["account_id"], config["token_digest"], config["encrypted_password"]))
                db.execute("""UPDATE connector.sync_state s SET error=%s FROM connector.credentials c
                    WHERE s.account_id=%s AND c.account_id=s.account_id AND c.revoked_at IS NULL
                    AND c.token_digest=%s AND s.requested=%s""",
                           (message, config["account_id"], config["token_digest"], config["requested"]))
            finally:
                advisory_lock(db, config["account_id"], 918057425, acquire=False)


if __name__ == "__main__":
    import MetaTrader5 as mt5

    cipher = hosted_cipher()
    if cipher is None:
        raise SystemExit("Set EDGEAURA_HOSTED_MT5_KEY to the same Fernet key as the API.")
    start = datetime.fromisoformat(os.environ.get("EDGEAURA_HOSTED_MT5_HISTORY_FROM", "2025-01-01")).replace(tzinfo=timezone.utc)
    terminal = os.environ["EDGEAURA_HOSTED_MT5_TERMINAL"]
    if not os.path.isfile(terminal):
        raise SystemExit("EDGEAURA_HOSTED_MT5_TERMINAL must point to a dedicated terminal64.exe.")
    worker_id = os.environ.get("EDGEAURA_HOSTED_MT5_WORKER_ID", "").strip()
    if not 0 < len(worker_id) <= 120:
        raise SystemExit("Set EDGEAURA_HOSTED_MT5_WORKER_ID to a unique name for this terminal.")
    run(mt5, os.environ["DATABASE_URL"], cipher, start, terminal, worker_id)
