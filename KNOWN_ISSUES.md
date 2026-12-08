# Known issues

## MT5 account connection

- MetaEditor compilation and real MT5 demo-terminal validation are pending.
  PostgreSQL and fixture browser verification cover the application side.
  Hosted Supabase authentication and production proxy behavior still require
  deployment validation. Apply all account migrations before pairing.
- Broker history can omit a distinct activation timestamp or opening fills.
  The journal shows recorded fills and tracks SL/TP changes between received
  snapshots. Broker-clock timestamps lack a historical timezone mapping.
  Snapshots cap positions and orders at 150 each and disclose truncation.
- Reconciliation upserts broker corrections for existing tickets. Broker-deleted
  tickets are not automatically removed. The terminal rescans the configured
  range after restart since it has no durable upload queue.
- Production integration requires a trusted HTTPS proxy. Rate limiting, audit records, private record
  export/deletion and production backup verification remain open.

## Workspace

- The dashboard uses realized synthetic results. Equity in a filtered selection
  is recalculated from the demo starting balance and selected closes. Intratrade
  drawdown, account return attribution, initial risk, and multi-currency analytics
  remain open. Chart dates currently use UTC, while journal and calendar dates use
  the display timezone.
- Journal editing, uploads, lifecycle reconstruction and weekly or yearly
  calendar views remain open. Weekly Review displays one deterministic demo week.
- Studio imports one UTC OHLC CSV per session and runs one open position or
  pending order at a time. The comparison chart shares the replay clock and
  retains its own viewport and crosshair. Settings, drawings and session saves
  are browser-local. Resuming a session requires the same CSV. Saved sessions
  are not synchronized across devices.
- Instrument presets are illustrative and broker contract specifications can
  differ. The simulator has no FX conversion, margin model, intrabar tick data
  or liquidity model. Risk-based quantities are estimated at the order
  reference. Gaps can change fill price and actual risk. Market fills use the
  next open. Ambiguous candles use the stop first, and an unordered target on
  an intrabar pending-entry candle is withheld. Fill timestamps and durations
  use candle timestamps.
- Drawing time anchors are projected to the visible timeframe. Channel width
  and position reward/risk are editable. Fibonacci extension is a two-anchor
  projection. Extended off-window anchors and the full drawing-tool matrix
  have not been individually exercised in browser tests. Flexible docking and
  linked chart viewports remain open.
- PWA installation, Docker image build, Vercel functions and performance targets
  require additional environment verification. See the test report for the
  local timeframe-switch benchmark.

## Market data and Studio limits

- Coinbase's public hostname could not be reached from the verification host.
  No live catalog count or genuine downloaded coverage was verified. Other
  venues and instrument classes require adapters. Local imports can carry
  any supported asset-class label.
- The market library uses local DuckDB and compressed Parquet snapshots.
  PostgreSQL metadata, separate raw archive storage, exchange session calendars,
  multi-worker jobs, public hosting and coverage charts remain open.
  Downloads are bounded to 120,000 candidate buckets per request. Each chart
  API page is bounded and the Studio caps the working window at 12,000 (date
  jump opens a fresh window). Venue licensing applies to downloaded records.
- Coverage reports describe observed data, not the exchange's earliest
  available date. Imported gaps are unclassified. Crypto gaps can reflect
  periods without trades. No fills or candles are invented.
- Chart order levels can be selected by clicking, and active order levels are
  displayed. Drag editing, stop-limit, trailing stops, multi-target orders,
  margin and cross-currency settlement are pending.
- Studio studies currently cover SMA, EMA and volume. Additional oscillators,
  advanced templates, crosshair linking and three/four-chart layouts are pending.
- Saved sessions are browser-local. Server-backed order checkpoints require
  the same loaded starting boundary. Reopening after backfill or prepending
  older history may require navigating back to the original range.

## Current market data and archive boundaries

- Bitstamp Exchange spot discovery and REST polling were verified. The
  archive and official BTC/USD feed are intentionally separate. The archive
  uses a provenance-documented community mirror and retains only positive-volume
  observations. Excluded slots can reflect no trades or upstream omissions.
- Coinbase, Dukascopy's datafeed and HistData's download site were unavailable
  in this environment. MT5 and Dukascopy normalized imports and native HistData
  Generic ASCII M1 are file workflows. Venue discovery currently covers
  cryptocurrency spot markets. Live stocks, futures, forex and CFD feeds
  remain open.
- Current data uses REST polling. Provider WebSockets, session-aware exchange
  calendars and automatic composition of archive and official segments remain
  open. Charts shows scheduled venue hours and snapshot freshness. A forming
  candle is available only while the provider supplies a fresh current bucket.
- Dataset metadata remains local DuckDB even when PostgreSQL account records
  are configured. Historical Parquet exports and snapshots remain local.

## Multi-platform account connections

- Hosted MT5 is implemented against the official terminal interface. It requires
  a dedicated Windows host and has yet to be verified with a live demo terminal.
  MT5 terminal-side credential persistence also needs deployment validation.
- cTrader needs Spotware OAuth approval, account consent and an account sync
  implementation. cTrader and other platforms are shown with an availability
  explanation and do not accept credentials.
- Broker history and periodic snapshots limit the events that can be recorded.
  Separately booked account charges appear in broker activity. They cannot be
  attributed to a trade unless the source supplies a reliable link.
