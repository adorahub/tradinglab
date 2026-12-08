# Progress

| Milestone | Status |
| --- | --- |
| 1. Application foundation | Local Vite/FastAPI application, responsive shell, ten routes and first database migrations |
| 2. Authentication and storage | Supabase email auth UI, profile and multi-account registry implemented. Owner isolation verified on local PostgreSQL. Hosted auth remains unverified |
| 3. MT5 connector | Read-only account pairing, monitoring, broker snapshots and private journal implemented. PostgreSQL and fixture browser tests pass. MetaEditor and demo terminal validation pending |
| 4–5. Journal, overview and analytics | Working demo views with stored synthetic data, search, filters, CSV export, detail breakdown, monthly calendar with swipeable trade cards and synthetic execution details, and financial statistics |
| 6–7. Charts and backtesting | Studio supports synchronized CSV replay from one minute to one month where source resolution permits, an optional comparison chart, local chart and drawing settings, and instrument-aware simulated orders with browser-local session restore |
| 8. Performance reviews | Fixed demo-week calculations. Scheduling, rule detection, live comparison and historical review storage pending |
| 9. Mobile and deployment | Responsive navigation, PWA manifest and static offline shell, Vercel config and backend Dockerfile. Hosted deployment and device installation unverified |
| 10. Quality assurance | See [test report](TEST_REPORT.md). Initial timeframe switch benchmark recorded. Interactive FPS and device coverage remain open |

## EdgeAura MT5 account workspace

Trading Accounts supports multiple accounts with nickname and account categories,
one-time pairing, terminal verification, history synchronization, rename,
reconnect and revocation. Account cards show the last reported balance and
equity, P&L, open positions and pending orders. Account filters open private
journal and analytics views with broker fills and partial exits.

The backend verifies the signed-in owner, hashes each pairing token, and
requires HTTPS in production. The EA reports broker records and heartbeat
snapshots, and retries and reconciles after reconnecting. The current evidence
comes from PostgreSQL integration tests and a Playwright fixture. Real MT5
terminal and hosted Supabase validation remain pending. See the
[Linux and Windows VPS installation and verification guide](connector/README.md).

## Frontend and Studio work

The workspace uses Motion for React for route entry, with reduced-motion
preferences respected. The Studio adds a resizable primary chart, comparison
panel, fullscreen controls, and a collapsible order ticket. Drawing tools
support creation, selection, anchor editing, repositioning, locking, visibility,
deletion and undo/redo. A drawing key ties annotations to the imported CSV.

The simulation takes contract and lot-step settings, sizes fixed lots or risk,
and records closed and partially closed fills. The pending order, fill and
adjustment state is computed only from revealed bars and actions at that replay
position. Replay saves are local to the browser and require the same CSV.

## Market Data Center and chart overhaul

Implemented a loopback-only Market Data Center, searchable Coinbase catalog
adapter, local watchlist, bounded candle APIs, validated CSV and Parquet import
and export, and a persistent download queue. Studio can use imported data
with venue provenance, bounded page loading and a UTC date jump. The chart
adds Area, Heikin-Ashi, volume, SMA/EMA, price scale controls and 2m through
yearly options where the source interval is compatible. Chart order levels,
pending cancellation and basic session terminal statistics are available.
Additional drawing tools support arrows, brushes, ranges, extension and visual
styling. See the test report for verified paths.

Next, connect a historical provider from a network that can reach its official
endpoints. Verify discovery and download coverage on two instruments, then
implement resuming server-backed replay by candle timestamp and a durable
multi-worker job runner before broadening provider coverage.

## Genuine historical data and Charts

The separate Charts workspace and Backtesting Studio share Lightweight Charts.
Charts opens stored market candles, supports date jumps and progressive
backward paging, and shows archive or venue provenance. Spot-market discovery,
official historical downloads and current quote polling were verified against
Bitstamp. Two feeds of the same instrument remain distinct.

The local Bitstamp BTC/USD archive imported 5,102,640 observed one-minute
candles from 2016-12-01 through 2026-12-07. Zero-volume rows were excluded
because the upstream archive uses zero-volume flat bars for some missing
minutes. Separate official BTC/USD and ETH/USD windows were downloaded.
Enabled current synchronization persists across backend restarts, and the
forming candle lives outside historical replay storage.

Next, add timestamp-based continuation across separately attributed archive
and official candle segments. Verify stream reconnects and implement
multi-venue calendars before adding derivatives and broker-specific live feeds.

## Hosted investor login and trade costs

Trading Accounts offers terminal pairing and hosted MT5 investor login. Hosted
login requires HTTPS, encrypted credential storage, and a Windows worker
heartbeat. The broker journal includes a paginated deal and balance activity
ledger. Account cards and trade analytics show swap, commission, and execution
fees separately. Closed-trade details distinguish execution reason from
financial outcome. Real hosted MT5 testing and cTrader integration are pending.

## Hosted MT5 worker pool

Hosted MT5 workers have unique identities and report separate heartbeats.
PostgreSQL schedules due accounts and prevents two workers from polling the
same account at once. Several isolated Windows terminal instances can share the
queue. Database concurrency is covered by integration tests. Hosted Windows,
real broker compatibility, capacity and public deployment remain unverified.

## Multi-platform account connection milestone

The signed-in Connect Account modal defaults to hosted MT5, with a searchable
broker and prop-firm directory, manual provider and server entry, permission
notice, password visibility and queued verification status. The directory
distinguishes provider-documented MT5 availability from EdgeAura live sync
validation. Other platforms show coming-soon states.

The read-only MT5 adapter and Windows worker now use outbound HTTPS instead of
a database login on the workstation. The API stores encrypted credentials and
uses expiring account leases to isolate synchronization and fence off stale
workers. Existing account IDs, credentials and journal records survive a move
to a new worker using the same API and encryption key. Broker demo verification
and Windows deployment remain pending.
