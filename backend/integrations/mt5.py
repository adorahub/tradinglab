"""Read-only MetaTrader5 Python adapter. The caller supplies the official SDK."""
import time
from datetime import datetime, timezone

from ..ingestion import Batch
from .base import AccountAccess, SyncFailure


def level(value):
    return value if value else None


def deal_record(deal, order):
    return {
        "deal_ticket": str(deal.ticket), "order_ticket": str(deal.order),
        "position_identifier": str(deal.position_id), "broker_time_msc": deal.time_msc,
        "symbol": deal.symbol, "deal_type": deal.type, "entry": deal.entry, "reason": deal.reason,
        "price": deal.price, "volume": deal.volume, "profit": deal.profit, "commission": deal.commission,
        "swap": deal.swap, "fee": deal.fee, "stop_loss": level(getattr(deal, "sl", getattr(order, "sl", None))),
        "take_profit": level(getattr(deal, "tp", getattr(order, "tp", None))), "order_kind": order.type if order else None,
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


class MT5Adapter:
    def __init__(self, sdk, terminal):
        self.sdk = sdk
        self.terminal = terminal

    def pull(self, access: AccountAccess, start: datetime, generation: int):
        sdk = self.sdk
        try:
            if not sdk.initialize(self.terminal, login=int(access.login), server=access.server,
                                  password=access.secret, timeout=15000, portable=True):
                raise SyncFailure("login" if sdk.last_error()[0] == -6 else "unavailable")
            account = sdk.account_info()
            if not account or str(account.login) != access.login or account.server != access.server:
                raise SyncFailure("terminal")
            if account.trade_allowed is not False:
                raise SyncFailure("permission")
            terminal_info = sdk.terminal_info()
            if not terminal_info or terminal_info.tradeapi_disabled is not True:
                raise SyncFailure("terminal")
            if account.currency != access.currency:
                raise SyncFailure("currency")
            positions, orders = sdk.positions_get(), sdk.orders_get()
            now = datetime.now(timezone.utc)
            deals, history_orders = sdk.history_deals_get(start, now), sdk.history_orders_get(start, now)
            if any(item is None for item in (positions, orders, deals, history_orders)):
                raise SyncFailure("unavailable")
            confirmed = sdk.account_info()
            if not confirmed or confirmed.login != account.login or confirmed.server != account.server:
                raise SyncFailure("terminal")
            by_ticket = {order.ticket: order for order in history_orders}
            snapshot = snapshot_record(account, positions, orders)
            scan_id = time.time_ns() // 1_000_000
            for offset in range(0, max(len(deals), 1), 100):
                page = deals[offset:offset + 100]
                yield Batch(
                    broker_login=access.login, broker_server=access.server, currency=access.currency,
                    deals=[deal_record(deal, by_ticket.get(deal.order)) for deal in page],
                    snapshot=snapshot if offset == 0 else None,
                    progress={"generation": generation, "received": offset + len(page),
                              "total": len(deals), "history_from": int(start.timestamp()), "scan_id": scan_id},
                )
        finally:
            sdk.shutdown()
