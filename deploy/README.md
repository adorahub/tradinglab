# EdgeAura hosted investor login deployment

The public web application and API run together on a Linux Docker host.
A Windows worker connects to Supabase independently. Customers connect from
EdgeAura over HTTPS and do not install MT5 themselves.

1. Apply the database migrations in filename order.
2. Point the EdgeAura hostname at the Linux Docker host and make ports 80 and
   443 available. Set the Supabase Authentication site URL and allowed
   redirect URL to the public EdgeAura origin.
3. On the Docker host, provide a private environment file with
   `EDGEAURA_DOMAIN` (hostname only), `DATABASE_URL`, `EDGEAURA_SUPABASE_URL`,
   `EDGEAURA_SUPABASE_PUBLISHABLE_KEY` and `EDGEAURA_HOSTED_MT5_KEY`. The
   database URL and encryption key belong in operator secret storage. Only
   the Supabase URL and publishable key are passed to the frontend build.
4. From the repository root on the Linux host run
   `docker compose --env-file /path/to/private.env -f deploy/compose.yaml up -d --build`.
   Caddy serves the website, obtains TLS for the hostname, and proxies
   `/api/*`. PostgreSQL and FastAPI have no published container ports.
5. Configure a Windows host using the [hosted MT5 worker instructions](../connector/README.md#hosted-mt5-investor-login).
   Use the same encryption key as the API and give the worker a unique ID.
6. Register on the HTTPS site and open **Trading Accounts → Connect Account**.
   Start with an MT5 demo investor login. Verify sync against the terminal
   before asking customers to connect actual accounts.

If the Docker subnet conflicts with existing networking, change it and update
the Caddy address and Uvicorn trusted proxy address together.

## Use a Vercel frontend

Import `frontend` as a Vite project. Set its existing
`VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` variables and set
`TRADELAB_API_URL` to the **public HTTPS origin of the deployed FastAPI
backend**, without an `/api` suffix. Redeploy and set the Vercel production
URL as the Supabase Auth site URL. The Vercel relay forwards broker account,
journal, connector, demo, and health endpoints to FastAPI and preserves the
upstream status. Market-data storage remains local to the workspace.
Keep the database URL and worker encryption key on the API and worker
hosts. The Vercel frontend requires neither secret.
