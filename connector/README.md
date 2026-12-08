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

Customers sign in to EdgeAura and enter an account number, broker-issued MT5
server, account currency, and investor password. EdgeAura runs the terminal.
Customers can trade on mobile without installing an EA on their device.

### Prepare the hosted API

1. Apply all migrations, including `202612080004_hosted_mt5_leases.sql`.
   Deploy the API over HTTPS. On the API host, set the existing
   `EDGEAURA_HOSTED_MT5_KEY` and a private `EDGEAURA_MT5_WORKER_TOKEN`.
   Generate a worker token on the operator machine.

   ```bash
   python3 -c "import secrets; print(secrets.token_urlsafe(32))"
   ```

   Store the token in your operator secret manager and the API project's
   environment variables. The worker needs the same token and Fernet key.
   Keep both out of Git and out of the frontend. If the Fernet key has been
   disclosed, replace it before connecting accounts. Keep it stable during a
   normal worker migration so existing credentials can still be decrypted.

### Start the worker on your PC

The current development machine reports Linux. The official MetaTrader5
Python package uses a Windows terminal. Linux can host the website and API,
but the worker needs an x64 Windows installation on your PC, a Windows VM,
or a Windows VPS. There is no native Linux worker in this release. On Linux
you can confirm your current OS with `uname -s`.

1. On Windows, install Git, 64-bit Python 3.12, and MT5. Use a dedicated
   Windows user and a separate portable terminal directory for each worker.
   Keep it separate from your personal trading terminal. In MT5 **Tools →
   Options → Expert Advisors**, enable **Disable automatic trading through
   the external Python API**. Under **Server**, turn off password remembering
   and startup credential retention. Verify terminal-side credential storage
   with a demo account before serving customers. The worker rejects sessions
   that report trading permission or leave the Python trading API enabled.
2. In PowerShell, open your EdgeAura repository and run these commands. Replace
   the terminal path with the actual portable terminal executable.

   ```powershell
   py -3.12 -m venv .venv
   .\.venv\Scripts\python.exe -m pip install -r requirements.txt MetaTrader5
   $env:EDGEAURA_WORKER_API_URL = 'https://edgeaura-api.vercel.app'
   $env:EDGEAURA_HOSTED_MT5_TERMINAL = 'C:\EdgeAura\MT5\terminal64.exe'
   $env:EDGEAURA_HOSTED_MT5_WORKER_ID = 'my-pc-01'
   $env:EDGEAURA_HOSTED_MT5_HISTORY_FROM = '2025-01-01'
   $env:EDGEAURA_MT5_WORKER_TOKEN = [System.Net.NetworkCredential]::new('', (Read-Host 'Worker API token' -AsSecureString)).Password
   $env:EDGEAURA_HOSTED_MT5_KEY = [System.Net.NetworkCredential]::new('', (Read-Host 'Worker encryption key' -AsSecureString)).Password
   .\.venv\Scripts\python.exe -m backend.hosted_mt5_worker
   ```

   Keep the Windows session and worker running. Allow outbound HTTPS to the
   EdgeAura API and allow MT5 to reach the broker. The worker opens no inbound
   port and needs no PostgreSQL credentials. The terminal directory is locked
   to prevent another EdgeAura process from using the same instance.
3. Test via **Trading Accounts → Connect Account → MetaTrader 5** with a demo
   investor login. Compare balance, equity, open positions, pending orders,
   and recorded fills against MT5. Use **Sync history** and confirm the same
   deal tickets are not duplicated. Disconnect and confirm uploads stop.
4. To move to a VPS, stop the PC worker and repeat the Windows setup there
   with the same API origin, Fernet key and worker token. Use a different
   worker ID. Existing credentials and sync state stay on the hosted API's
   database. An interrupted lease expires automatically.

### Coverage and limitations

PostgreSQL schedules accounts and prevents concurrent worker claims. Each
dedicated terminal reads one customer account per job. Transport and data
isolation have fixture coverage. Windows terminal and broker behavior still
require a live demo validation. Historic SL/TP values are only populated when
the SDK or broker order exposes them. Separately booked charges appear in
broker activity and stay separate from trade fees without a broker linkage.
The history start is operator-configurable. Full rescans are suitable for early
validation and require capacity testing before public rollout.

Provider links document platform availability for particular entities or
regions. They do not establish the right to use a remote sync service.
Check the broker's terms, location restrictions, and the platform assigned
to the specific account. Other platforms in the directory are coming soon.
