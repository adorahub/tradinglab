# EdgeAura read-only MT5 connector

In terminal-pairing mode, EdgeAura pairs with an MT5 terminal that is already
signed in. Enter broker credentials in MT5 when using this mode. The Expert Advisor
reads history, account values, positions and pending orders. It has no trading,
withdrawal or transfer functions.

## Set up EdgeAura

1. Apply the SQL files in [supabase/migrations](../supabase/migrations) in filename
   order to a Supabase project. Enable email authentication and allow the EdgeAura
   URL for authentication redirects. Configure the server with a PostgreSQL
   connection string for a role permitted to access the connector tables. Keep the
   connection string on the backend.
2. From the repository root on Linux, start the backend in one terminal. Replace
   the example project values with your own. Use a private environment file or a
   secret manager for the database connection string.

   ```bash
   python3 -m venv .venv
   .venv/bin/pip install -r backend/requirements.txt
   export DATABASE_URL='YOUR_POSTGRES_CONNECTION_STRING'
   export EDGEAURA_SUPABASE_URL='https://YOUR_PROJECT.supabase.co'
   export EDGEAURA_SUPABASE_PUBLISHABLE_KEY='YOUR_PUBLISHABLE_KEY'
   export EDGEAURA_ALLOW_HTTP_LOOPBACK=1
   .venv/bin/python -m uvicorn backend.main:app --host 127.0.0.1 --port 8010
   ```

3. From the repository root in a second terminal, start the frontend.

   ```bash
   cd frontend
   export VITE_SUPABASE_URL='https://YOUR_PROJECT.supabase.co'
   export VITE_SUPABASE_PUBLISHABLE_KEY='YOUR_PUBLISHABLE_KEY'
   export TRADELAB_API_URL='http://127.0.0.1:8010'
   npm ci
   npm run dev -- --host 127.0.0.1
   ```

4. Open `http://127.0.0.1:3000/#accounts` and sign in. Select **Connect Account**,
   choose MetaTrader 5 and enter a nickname, category, numeric MT5 login, exact
   broker server name and account currency. Generate the pairing token and keep
   the setup dialog open. The token is displayed once.

For production, serve the frontend and forward all `/api/` requests to FastAPI
on the same HTTPS origin. The existing Vercel demo relay alone does not provide
the private account API. Set `EDGEAURA_ALLOW_HTTP_LOOPBACK=0` and
`EDGEAURA_CONNECTOR_URL=https://YOUR_DOMAIN/api/connector/deals`. Forward
`X-Forwarded-Proto` from the TLS proxy and configure Uvicorn's
`--forwarded-allow-ips` to trust only the reverse proxy IP. Use a private backend
listener and omit Authorization headers and request or response bodies from logs.
For a remote Windows VPS or separate Wine host, use the HTTPS endpoint.

## Install and test in MT5

1. On Linux, follow the official [MetaTrader 5 Wine installation guide](https://www.metatrader5.com/en/terminal/help/startworking/install_linux).
   A Windows VPS with the broker's MT5 desktop terminal and MetaEditor is also suitable.
   Sign in to a demo account in the desktop terminal.
2. In EdgeAura's pairing dialog, click **Download EdgeAuraMonitor.mq5**. In MT5, use
   **File → Open Data Folder** and place the downloaded `EdgeAuraMonitor.mq5`
   under `MQL5/Experts`. Open it in MetaEditor with **F4** and compile with
   **F7**. Check the compilation output, then refresh Expert Advisors in the
   terminal's Navigator.
3. Under **Tools → Options → Expert Advisors**, enable **Allow WebRequest for
   listed URL** and add the endpoint's origin. For MT5 on the same Linux host
   under Wine, add `http://127.0.0.1:8010`, enter
   `http://127.0.0.1:8010/api/connector/deals` as `Endpoint`, and set
   `AllowLocalHttp=true`. For production use the HTTPS origin and leave
   `AllowLocalHttp=false`. WebRequest requires an EA on a chart in the desktop
   terminal. [MetaQuotes WebRequest reference](https://www.mql5.com/en/docs/network/webrequest)
4. Attach the EA to one chart. In **Inputs**, set `Endpoint`, paste
   `ConnectorToken`, choose `HistoryFrom` using the broker server clock and
   leave `PollSeconds` at 15 initially. Start the range before any open positions
   you want to reconcile. Keep MT5 running. MT5 controls local EA input storage and may retain the token in its terminal files. Avoid saving or sharing EA presets,
   profiles, screenshots or logs containing the token. Protect the terminal data
   folder and rotate the token if it was exposed.
5. Select **Check connection** in EdgeAura. Compare login, server, currency,
   balance, equity and live rows with MT5. Compare account journal fills to
   **Toolbox → History**, including pending-order fills and partial exits when
   present. Select **Sync history**, wait for the next heartbeat and check the
   resulting progress and timestamps. Repeat the sync and confirm the journal
   contains no duplicate fills.
6. Close MT5 and wait for the heartbeat to expire. Restart MT5 and check
   reconciliation. Use **Disconnect** to revoke the token and confirm the old
   EA stops uploading. Use **Reconnect** to issue a replacement, update the EA
   inputs and verify again. Existing synchronized records are retained.

## What the records can show

Broker-reported deals provide fills, prices, sizes, timestamps, fees, swap and
exit reasons. The pending order's first recorded fill is shown alongside its
placement and completion time when available. A distinct activation timestamp can
be unavailable in MT5 history. The journal uses broker-clock times because the
terminal does not supply a historical timezone mapping in this connector. Stop
and target changes are recorded between successful snapshots, so intervening
changes and modifications before pairing may be unknown. Realized P&L reflects
received trading deals, with recorded commissions, fees and swap. Deposits,
withdrawals and separate account adjustments are outside that figure. Recent
balance and equity are point-in-time snapshots and may go stale while offline.

## Hosted MT5 investor login

Hosted MT5 lets users enter their MT5 account number, exact server, account
currency and investor password in EdgeAura. The operator supplies the Windows
host. The user's own desktop can be off. The Connect Account form enables hosted
login only when the API is on HTTPS and sees a recent worker heartbeat.

1. Apply all migrations, including `202612080003_hosted_mt5_workers.sql`. Use the HTTPS
   production API configuration above. Generate one Fernet key in a private
   operator shell with the project environment active.

   ```bash
   python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
   ```

   Store the result as `EDGEAURA_HOSTED_MT5_KEY` in the API and Windows worker
   secret stores. Keep it outside PostgreSQL, source control and logs.
2. On a dedicated Windows host, install a private MT5 desktop instance and
   64-bit Python. Run the worker under a dedicated Windows user in a persistent
   desktop session. Turn off terminal password remembering and external Python
   trading in MT5 settings. Restrict access to the Windows profile and terminal
   data directory. MT5 controls its local credential handling, which must be
   verified on the deployment before use with customer accounts.
3. From the repository on the Windows host, install the dependencies and start
   the worker with `DATABASE_URL` and `EDGEAURA_HOSTED_MT5_KEY` injected from the
   host's secret store. Replace the terminal path with the installed executable.
   Use private database connectivity.

   ```powershell
   py -m venv .venv
   .\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt MetaTrader5
   $env:EDGEAURA_HOSTED_MT5_TERMINAL = 'C:\EdgeAura\MT5\terminal64.exe'
   $env:EDGEAURA_HOSTED_MT5_HISTORY_FROM = '2025-01-01'
   $env:EDGEAURA_HOSTED_MT5_WORKER_ID = 'mt5-worker-01'
   .\.venv\Scripts\python.exe -m backend.hosted_mt5_worker
   ```

4. In EdgeAura choose **Connect Account → MetaTrader 5 · hosted investor login**.
   Use an MT5 demo investor credential. Check balance, equity, open trades,
   order history and broker activity against the terminal. Use a known charge
   or swap-bearing trade to check that commission, swap and execution fee stay
   separate. Disconnect and verify that the encrypted credential is deleted.

Hosted mode has application/database tests using an MT5-shaped fixture. Windows and real broker compatibility are awaiting validation. Each worker
runs one terminal and processes accounts serially. Multiple workers can run
against the same database. Give every worker a unique ID and its own Windows
user profile and portable terminal directory. Connect workers using the direct
database endpoint or **Session pooler**. The worker holds session-level
PostgreSQL locks to prevent concurrent syncs for the same account, so transaction
pooling is unsuitable. A worker crash releases its session locks, allowing
another worker to pick up the account. Upgrade the API and workers together
after applying the migration because workers now register individual heartbeats.
Measure MT5 login time and history scans under representative load before
opening registration to customers. Brokers may provide different history
ranges and some order edits or standalone costs may be available only as balance
operations. The activity ledger keeps standalone operations separate from
trade-level costs because the broker may provide no trade linkage.

cTrader and other platforms are not enabled. cTrader uses its own read-only
OAuth approval and does not use MT5 investor credentials.
