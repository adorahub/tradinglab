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
