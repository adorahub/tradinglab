# Known issues

- The MT5 source has not been compiled in MetaEditor or verified against a terminal.
  Its first version imports historical deals and heartbeats. It does not yet
  capture open positions, fills amended by the broker, pending orders, deal
  deletions, money flows, snapshots or SL/TP changes. Timestamp normalization and
  durable buffering remain open.
- Private account creation needs a configured Supabase project with both
  migrations applied. Owner isolation passed local PostgreSQL tests. Hosted authentication and password
  recovery remain unverified. Rate limiting, audit records, export and deletion
  of private records, and production backup verification remain open.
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
