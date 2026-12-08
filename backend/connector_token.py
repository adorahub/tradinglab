"""Issue or revoke an account-specific connector token from a trusted shell."""

import argparse
import hashlib
import os
import secrets
from contextlib import ExitStack
from uuid import UUID

import psycopg


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    actions = parser.add_subparsers(dest="action", required=True)
    issue = actions.add_parser("issue")
    issue.add_argument("account_id", type=UUID)
    issue.add_argument("broker_login")
    issue.add_argument("broker_server")
    revoke = actions.add_parser("revoke")
    revoke.add_argument("account_id", type=UUID)
    args = parser.parse_args()
    dsn = os.environ.get("DATABASE_URL")
    if not dsn:
        parser.error("DATABASE_URL must be configured")
    token = None
    with ExitStack() as stack:
        tty = None
        if args.action == "issue":
            try:
                tty = stack.enter_context(open("/dev/tty", "w", encoding="utf-8"))
            except OSError:
                parser.error("Token issuance requires an interactive terminal. Use the EdgeAura pairing wizard otherwise.")
        db = stack.enter_context(psycopg.connect(dsn, connect_timeout=5))
        if args.action == "issue":
            token = secrets.token_urlsafe(32)
            db.execute("""
                INSERT INTO connector.credentials (account_id, token_digest, broker_login, broker_server)
                VALUES (%s, %s, %s, %s)
                ON CONFLICT (account_id) DO UPDATE SET
                  token_digest = excluded.token_digest, broker_login = excluded.broker_login,
                  broker_server = excluded.broker_server, revoked_at = NULL, last_seen_at = NULL
                """, (args.account_id, hashlib.sha256(token.encode()).digest(), args.broker_login, args.broker_server))
        else:
            db.execute("UPDATE connector.credentials SET revoked_at = now() WHERE account_id = %s", (args.account_id,))
        db.commit()
        if tty and token:
            tty.write(token + "\n")
            tty.flush()


if __name__ == "__main__":
    main()
