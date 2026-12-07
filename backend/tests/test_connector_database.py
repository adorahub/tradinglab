import hashlib
import os
from uuid import uuid4

import psycopg
import pytest
from fastapi import HTTPException

from backend.ingestion import Batch, ingest_batch

DSN = os.environ.get("TRADELAB_TEST_DATABASE_URL")
pytestmark = pytest.mark.skipif(not DSN, reason="Requires an isolated test PostgreSQL database with migrations applied")


def test_connector_dedup_revocation_and_owner_isolation():
    first, second, account, other_account = (uuid4() for _ in range(4))
    digest = hashlib.sha256(uuid4().bytes).digest()
    batch = Batch.model_validate({
        "broker_login": "42", "broker_server": "Demo", "currency": "USD", "deals": [{
            "deal_ticket": "9007199254740993", "order_ticket": "10", "position_identifier": "7",
            "broker_time_msc": 1780000000000, "symbol": "GBPUSD",
            "deal_type": 1, "entry": 1, "reason": 2, "price": 1.2, "volume": 0.25,
            "profit": 25, "commission": -1, "swap": 0, "fee": 0,
        }],
    })
    with psycopg.connect(DSN) as db:
        db.execute("INSERT INTO auth.users (id) VALUES (%s), (%s)", (first, second))
        db.execute(
            """INSERT INTO public.trading_accounts (id, user_id, label, broker, currency)
            VALUES (%s, %s, 'Test first', 'Demo', 'USD'), (%s, %s, 'Test second', 'Demo', 'USD')""",
            (account, first, other_account, second),
        )
        db.execute(
            "INSERT INTO connector.credentials (account_id, token_digest, broker_login, broker_server) VALUES (%s, %s, '42', 'Demo')",
            (account, digest),
        )
    try:
        assert ingest_batch(DSN, digest, batch) == {"accepted": 1, "inserted": 1}
        assert ingest_batch(DSN, digest, batch) == {"accepted": 1, "inserted": 0}
        with psycopg.connect(DSN) as db:
            record = db.execute("SELECT deal_ticket, position_identifier FROM connector.deals WHERE account_id = %s", (account,)).fetchone()
            assert record == (9007199254740993, 7)
            db.execute("UPDATE connector.credentials SET revoked_at = now() WHERE account_id = %s", (account,))
        with pytest.raises(HTTPException) as denied:
            ingest_batch(DSN, digest, batch)
        assert denied.value.status_code == 401

        with psycopg.connect(DSN) as db:
            db.execute("SELECT set_config('request.jwt.claim.sub', %s, true)", (str(first),))
            db.execute("SET LOCAL ROLE authenticated")
            assert db.execute("SELECT id FROM public.trading_accounts").fetchall() == [(account,)]
            with pytest.raises(psycopg.errors.InsufficientPrivilege):
                with db.transaction():
                    db.execute(
                        "INSERT INTO public.trading_accounts (user_id, label, broker, currency) VALUES (%s, 'Denied', 'Demo', 'USD')",
                        (second,),
                    )
    finally:
        with psycopg.connect(DSN) as db:
            db.execute("DELETE FROM auth.users WHERE id IN (%s, %s)", (first, second))
