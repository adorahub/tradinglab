"""Read-only synthetic workspace. This database is never used for brokerage records."""

import os
import sqlite3
from contextlib import closing
from datetime import datetime, timedelta, timezone
from random import Random

STARTING_BALANCE = 20_000
SYMBOLS = ("EURUSD", "GBPUSD", "NAS100", "XAUUSD", "SP500")
SESSIONS = ("London", "New York", "Asia")


def seed(db):
    db.execute("""
        CREATE TABLE IF NOT EXISTS demo_trades (
            id INTEGER PRIMARY KEY, closed_at TEXT NOT NULL, symbol TEXT NOT NULL,
            session TEXT NOT NULL, side TEXT NOT NULL,
            gross_cents INTEGER NOT NULL, costs_cents INTEGER NOT NULL,
            holding_minutes INTEGER NOT NULL
        )
    """)
    db.execute("CREATE INDEX IF NOT EXISTS demo_closed_at ON demo_trades(closed_at)")
    random = Random(73)
    first = datetime(2026, 11, 2, 9, tzinfo=timezone.utc)
    fixtures = []
    for day in range(29):
        date = first + timedelta(days=day)
        if date.weekday() >= 5:
            continue
        for hour in range(random.randint(2, 5)):
            gross = random.randint(4900, 21800) if random.random() < 0.65 else -random.randint(3800, 16300)
            fixtures.append((
                len(fixtures) + 1, (date + timedelta(hours=hour * 2)).isoformat(),
                random.choice(SYMBOLS), random.choice(SESSIONS),
                random.choice(("Buy", "Sell")), gross, random.randint(170, 490), random.randint(15, 270),
            ))
    db.executemany("INSERT OR IGNORE INTO demo_trades VALUES (?, ?, ?, ?, ?, ?, ?, ?)", fixtures)


def sample_execution(trade):
    """Add reproducible, internally consistent synthetic execution examples."""
    symbol = trade["symbol"]
    base, contract, decimals = {
        "EURUSD": (1.08, 100_000, 5), "GBPUSD": (1.26, 100_000, 5),
        "XAUUSD": (2390, 100, 2), "NAS100": (20100, 1, 2), "SP500": (5700, 1, 2),
    }[symbol]
    identifier = trade["id"]
    lots = 0.01 if contract > 1 else 1
    multiplier = lots * contract
    tick = 10 ** -decimals
    direction = 1 if trade["side"] == "Buy" else -1
    gross = trade["gross_cents"] / 100
    entry = base + identifier * tick
    exit_price = entry + direction * gross / multiplier
    reason = "Manual close" if identifier % 3 == 0 else "Take profit" if gross > 0 else "Stop loss"
    stop = exit_price if reason == "Stop loss" else entry - direction * (max(120, abs(gross) + 20) / multiplier)
    target = exit_price if reason == "Take profit" else entry + direction * abs(entry - stop) * 2
    origins = ("Market order", trade["side"] + " Limit", trade["side"] + " Stop")
    order = origins[identifier % len(origins)]
    risk_cents = round(abs(entry - stop) * multiplier * 100)
    entered = datetime.fromisoformat(trade["closed_at"]) - timedelta(minutes=trade["holding_minutes"])
    return {
        "entered_at": entered.isoformat(), "entry_origin": order,
        "execution_mode": "Instant execution" if order == "Market order" and identifier % 2 else
                          "Market execution" if order == "Market order" else None,
        "entry_price": f"{entry:.{decimals}f}", "exit_price": f"{exit_price:.{decimals}f}",
        "stop_loss": f"{stop:.{decimals}f}", "take_profit": f"{target:.{decimals}f}",
        "lots": lots, "initial_risk_cents": risk_cents,
        "planned_rr": round(abs(target - entry) * multiplier * 100 / risk_cents, 4),
        "exit_reason": reason,
    }


def read_workspace():
    with closing(sqlite3.connect(os.environ.get("TRADELAB_DEMO_DB", "tradelab-demo.sqlite3"))) as db:
        db.row_factory = sqlite3.Row
        with db:
            seed(db)
        trades = [dict(row) for row in db.execute("SELECT * FROM demo_trades ORDER BY closed_at, id")]
    return {
        "environment": "demo", "currency": "USD", "timezone": "Africa/Lagos",
        "starting_balance": STARTING_BALANCE,
        "trades": [{**trade, "execution": sample_execution(trade)} for trade in trades],
    }
