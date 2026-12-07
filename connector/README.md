# MT5 historical monitor

This is an initial read-only connector for historical deals and heartbeats. It has
not been compiled or exercised in MetaTrader. Use a demo terminal for validation.

1. Apply both Supabase migrations and create a private trading account entry with
   the same currency as the terminal. Use its UUID from the account registry.
2. From a trusted backend shell set `DATABASE_URL` and run
   `python -m backend.connector_token issue ACCOUNT_UUID MT5_LOGIN BROKER_SERVER`.
   Copy the resulting secret to the terminal's connector settings. A second issue
   replaces the old token. Use `python -m backend.connector_token revoke ACCOUNT_UUID`
   to stop access.
3. Copy `TradeLabMonitor.mq5` into `MQL5/Experts` and compile it in MetaEditor.
   Add the HTTPS origin to Tools → Options → Expert Advisors → Allow WebRequest
   for listed URL. Attach the EA to one chart. Set the full HTTPS URL ending
   in `/api/connector/deals`, the token and a start date.
4. Verify the Experts log and the backend `connector.credentials.last_seen_at`
   and `connector.deals` records. Disconnect and reconnect the test terminal.
   Confirm that deal counts remain stable after replaying identical batches.

The terminal retries a failed batch in memory. Restart recovery rescans terminal
history. The ingest route keys records by account and deal ticket. Timestamps are
preserved as reported by the broker terminal. Broker offset normalization,
broker-side amendments, trade reconstruction, snapshots, open positions, orders,
persistent local buffering, and Windows/Wine validation remain open.
