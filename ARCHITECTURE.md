# Architecture

React and TypeScript run in Vite. Tailwind and centralized CSS variables style
the responsive navigation and workspace. TanStack Query loads the demo and
private profiles. Lightweight Charts renders the realized performance curve
and imported candle replay. Hash routes support direct navigation on static
hosting. The command palette uses a native modal dialog.

FastAPI provides the demo API and an independent MT5 ingestion route. The demo
database is SQLite so a fresh checkout starts without a database service.
Production profiles and account metadata use Supabase Auth and PostgreSQL with
owner-scoped row-level security. The browser uses a publishable Supabase key.
The connector uses a separate backend database credential. Only token digests
are stored in PostgreSQL. Terminal timestamps are kept in their source form
until offset normalization can be implemented. The standalone reconstruction
module models partial fills, partial exits, hedging and netting reversals. Its
results are currently exercised by fixtures and are not published to the UI.

CSV replay runs in browser memory. Only the file digest, cursor, chart style
and timeframe are saved to local storage on request. Candle aggregation receives
the prefix revealed by the replay clock. Market entries are processed at the
following candle's open and the simulation chooses the stop if both stop and
target are reachable without a known ordering. Rewind recomputes outcomes from
the revealed prefix. A new order on a rewound clock drops later decisions.

The production service worker caches only the generated static app shell.
API responses and Supabase requests are excluded from the cache.

## Market Data Center

The local FastAPI market router separates provider discovery and candle fetching
from dataset queries. Coinbase Exchange is the first adapter. Provider identities
are scoped by venue and symbol. CSV and Parquet imports use a local provenance
identifier and do not merge aliases. Provider pages and uploads are validated
before becoming chartable.

DuckDB stores normalized candles and job checkpoints. After import or download
completion, touched UTC months are written as Zstandard Parquet snapshots and
atomically replaced per partition. Range queries return up to 3,000 candles and
explicit earlier/later availability. Studio opens up to 2,500 rows and reveals
a prefix based on one replay cursor. Older pages shift replay indices without
revealing future outcomes. A configurable saved chart can draw transformed
prices or studies while simulated fills still use raw source candles.

The market library is loopback-only in this implementation. A single process
owns local ingestion. Jobs persist their committed time boundary and interrupted
jobs can be resumed. There is no automatic public distribution of provider
data. Server-side authentication and PostgreSQL market metadata are future work.

Coinbase documents its candle schema, request limits and terms separately.
[Exchange candle API](https://docs.cdp.coinbase.com/api-reference/exchange-api/rest-api/products/get-product-candles) ·
[Rate limits](https://docs.cdp.coinbase.com/exchange/rest-api/rate-limits) ·
[Market data terms](https://www.coinbase.com/legal/market_data)
