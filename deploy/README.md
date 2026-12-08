# EdgeAura hosted investor login deployment

The public web application and API run together on a Linux Docker host.
A Windows worker polls the public API over HTTPS. Customers connect from
EdgeAura over HTTPS and do not install MT5 themselves.

1. Apply the database migrations in filename order.
2. Point the EdgeAura hostname at the Linux Docker host and make ports 80 and
   443 available. Set the Supabase Authentication site URL and allowed
   redirect URL to the public EdgeAura origin.
3. On the Docker host, provide a private environment file with
   `EDGEAURA_DOMAIN` (hostname only), `DATABASE_URL`, `EDGEAURA_SUPABASE_URL`,
   `EDGEAURA_SUPABASE_PUBLISHABLE_KEY`, `EDGEAURA_HOSTED_MT5_KEY`, and
   `EDGEAURA_MT5_WORKER_TOKEN`. The
   database URL and encryption key belong in operator secret storage. Only
   the Supabase URL and publishable key are passed to the frontend build.
4. From the repository root on the Linux host run
   `docker compose --env-file /path/to/private.env -f deploy/compose.yaml up -d --build`.
   Caddy serves the website, obtains TLS for the hostname, and proxies
   `/api/*`. PostgreSQL and FastAPI have no published container ports.
5. Configure a Windows host using the [hosted MT5 worker instructions](../connector/README.md#hosted-mt5-investor-login).
   Use the same worker token and encryption key as the API and give the worker a unique ID.
6. Register on the HTTPS site and open **Trading Accounts → Connect Account**.
   Start with an MT5 demo investor login. Verify sync against the terminal
   before asking customers to connect actual accounts.

If the Docker subnet conflicts with existing networking, change it and update
the Caddy address and Uvicorn trusted proxy address together.

## Use a Vercel frontend

The EdgeAura production alias `edgeauraa.vercel.app` uses the verified API
origin `https://edgeaura-api.vercel.app`. For other Vercel projects, import
`frontend` as a Vite project and set the existing
`VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` variables and set
`TRADELAB_API_URL` to the **public HTTPS origin of the deployed FastAPI
backend**, without an `/api` suffix. Redeploy and set the Vercel production
URL as the Supabase Auth site URL. The Vercel relay forwards broker account,
journal, connector, demo, and health endpoints to FastAPI and preserves the
upstream status. Market-data storage remains local to the workspace.
Keep the database URL and worker encryption key on the API and worker
hosts. The Vercel frontend requires neither secret.

### Host the public FastAPI API on Vercel

Create a **second project** from the same GitHub repository. Set the root
directory to the repository root (`./`) and the framework to **FastAPI**.
Keep your existing Vite project rooted at `frontend`.

On the new API project only, set `DATABASE_URL`, `EDGEAURA_SUPABASE_URL`,
`EDGEAURA_SUPABASE_PUBLISHABLE_KEY`, `EDGEAURA_HOSTED_MT5_KEY`, and
`EDGEAURA_MT5_WORKER_TOKEN`. These
values are in the private backend settings, not the frontend settings. Set
`EDGEAURA_CONNECTOR_URL` to the frontend HTTPS origin followed by
`/api/connector/deals` (for the existing deployment,
`https://edgeauraa.vercel.app/api/connector/deals`).

Deploy the API and check that its production URL plus `/api/health` returns
`{"status":"ok"}`. Redeploy the frontend. For a frontend project other than the EdgeAura
production alias, set its `TRADELAB_API_URL` to the API project origin. Open Trading Accounts and sign in. Hosted MT5
only becomes available after a Windows worker reports a recent heartbeat.
The Vercel API serves account and connector requests without running the local
market polling loop or the Windows worker.
