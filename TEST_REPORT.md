# Test report

Verified locally on 7 December 2026.

| Check | Result |
| --- | --- |
| Pytest against disposable PostgreSQL 19.0 with a simulated Supabase auth schema | 11 passed |
| Vitest | 6 passed |
| Playwright using installed Chrome against the production preview | 4 passed |
| TypeScript, Oxlint and Vite production build | Passed |
| Chrome offline shell check | Loaded offline. No API responses cached |

The backend suite covers duplicate deals, connector revocation, owner-scoped
account rows, request validation, demo fixture stability, partial fills, netting
reversals, hedged positions, and incomplete history. The browser suite covers
the dashboard, the journal, CSV download, mobile navigation and replay rewind.
The build emitted dependency module-directive warnings. Pytest emitted a
Starlette test-client deprecation warning.

A small Chrome benchmark used 5,000 synthetic one-minute bars and ten measured
3-minute/15-minute timeframe switches after two warm-up switches. Selection to
the second animation-frame callback was 33.2 ms median and 33.6 ms maximum. This
was one browser on one host. It does not establish a general latency or 60 FPS
guarantee.

The PostgreSQL test ran with both migrations applied and a locally simulated
`auth.uid()` function. Hosted Supabase authentication, email delivery,
MetaEditor compilation, terminal synchronization, deployment and actual device
installation remain unverified.

## Workspace and Studio upgrade

| Check | Result |
| --- | --- |
| TypeScript, Oxlint and production build | Passed |
| Vitest | 11 passed |
| Playwright in local Chrome | 8 passed |
| Pytest | 10 passed, 1 skipped because the isolated PostgreSQL URL was absent |
| Visual review | All ten routes captured before and after at 1440×960 and 390×844. No document-level overflow |

Playwright verified the existing dashboard, journal and calendar workflows,
replay rewind, chart comparison, drawing creation and persistence, lock
undo/redo, and restoring pending orders from a saved session. A duplicate
heading found in the first Motion screenshot pass was fixed and a regression
assertion added. The final screenshot pass checked that each route had one
page heading.

Unit tests cover lot rounding, contract sizing, transaction costs, partial
closure, breakeven, ambiguous pending fills, and prefix-only calendar-month
aggregation. The production bundle builds successfully. The database-dependent
integration test was skipped in this session and the previous PostgreSQL
results above remain historical.

The screenshot set is under `/tmp/tradelab-ui/after` in this workspace.

## Market Data Center and professional Studio

| Check | Result |
| --- | --- |
| TypeScript, Oxlint and production build | Passed |
| Vitest | 14 passed |
| Playwright in local Chrome | 10 passed |
| Pytest | 13 passed, 1 skipped because a separate PostgreSQL fixture was not configured |
| Visual review | Market Data Center and a loaded Studio at 1440×960, 834×1112 and 390×844 |

Pytest exercised duplicate folding, invalid and cross-site import rejection,
range pagination, Parquet export/reimport, isolated deletion, and a fixture
provider download that failed mid-range, resumed at its saved checkpoint and
did not create duplicate candles. Browser tests exercised CSV upload with asset
metadata, search, watchlist, opening the correct feed, Heikin-Ashi display and
replay, along with the existing journal, calendar, drawings and saved sessions.

No public provider history was downloaded in this workspace. The DNS/connection
checks for Coinbase Exchange and the Binance public hosts failed, so live
catalog size, provider coverage, observed gaps and downloaded symbols were
unverified. A labeled synthetic fixture was created solely in isolated storage
for the performance check and then deleted.

| Benchmark | Result |
| --- | --- |
| Fixture | 100,000 one-minute candles from 2025-01-01 00:00 through 2025-03-11 10:39 UTC |
| FastAPI range read, 2,500 candles, ten measurements | 79.4 ms median, 110.7 ms max |
| Chrome 3m/15m switches, 5,000 loaded candles, ten measurements | 62.0 ms median, 76.8 ms max through second animation frame |
| Isolated DuckDB bulk write, 100,000 rows | 0.33 s after switching to typed CSV staging, down from 50.27 s for array binding |

The timing figures are local measurements with one synthetic series. They do not
establish sustained frame rates, provider throughput or million-row performance.
Screenshots are in `/tmp/tradelab-market-review`.

## Verified historical and current market data

On 7 December 2026, the official Bitstamp dynamic markets endpoint returned
252 spot listings. The normalized community archive and direct API records
are stored separately.

| Verified data source | Stored candles at audit | Earliest UTC | Latest stored UTC | Unobserved minute slots |
| --- | ---: | --- | --- | ---: |
| BTC/USD · Bitstamp community archive | 5,102,640 | 2016-12-01 00:00 | 2026-12-07 04:41 | 165,162 |
| BTC/USD · official Bitstamp REST, after first catch-up | 2,219 | 2026-12-06 00:00 | 2026-12-07 12:58 | 0 |
| ETH/USD · official Bitstamp REST | 1,437 | 2026-12-06 00:00 | 2026-12-06 23:59 | 3 |

The archive import excluded 165,162 source rows with zero volume because
the provider mirror pads some missing minutes. No conflicting or duplicate
positive-volume archive timestamps were observed in the selected range.
The 120+ Parquet month partitions total 99,804,505 bytes. The official
BTC/USD feed produced a fresh quote, a separate current candle, and persisted
completed candles during catch-up. Browser/API verification confirmed that
the current candle was ahead of historical storage at the observation. Unit
tests exercised disconnection, stale classification, and recovery.

Ten measured bounded queries on the real 5.1-million-row archive, after two
warm-up queries, returned 2,500 candles each in **56.6 ms median and 83.7 ms
maximum**. Desktop, tablet and mobile Chrome opened the archive, paged
backward from 2,500 to 5,000 candles, jumped to January 2017 and rendered
without document-level horizontal overflow. Screenshots are under
`/tmp/tradelab-live-review`. These checks do not establish a sustained FPS.
