# Database schema

| Storage | Tables | Purpose |
| --- | --- | --- |
| Local demo SQLite | demo_trades | Deterministic synthetic closed trades with integer cents and UTC timestamps |
| Supabase public | profiles, trading_accounts | Profile preferences and account metadata, scoped to the authenticated owner with RLS |
| Backend-only PostgreSQL | connector.credentials, connector.deals | Account-bound credentials and append-only raw historical deal storage |

The connector deal primary key is the account UUID and MT5 deal ticket.
Order tickets and position identifiers are stored separately. Numeric ticket
columns preserve full decimal identifier strings without JavaScript rounding.
Raw JSON payloads retain the terminal's timestamps, execution fields and costs.
An ingestion transaction checks the token digest, terminal login, broker server
and currency before inserting any deal records or updating the heartbeat.

The schema for normalized trade summaries, order and position lifecycles, journal
metadata, trade rules, market-data storage, simulation sessions, reviews and
audit trails is pending.
