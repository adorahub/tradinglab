# Product requirements

The complete user specifications are in [the prompt log](docs/prompt-log.txt).
TradeLab must support a read-only view of connected MT5 accounts, an automatic
journal, performance analytics, historical replay and simulated trading,
scheduled reviews and desktop and mobile access. A real account can never be
modified through TradeLab. Financial records, historical data, and timestamps
must retain their provenance. Demo, live and simulated results have separate
paths. Missing source information remains unknown.

[Progress](PROGRESS.md) records implemented scope and remaining work.

## Market data and replay overhaul

The professional charting and universal market data specification is recorded
in prompts 14 and 15 of the prompt log. Catalog entries must be identified by
provider and symbol. Downloaded coverage must be measured, and synthetic
candles must remain explicitly identified. Capture verified execution prices
from the underlying OHLC series even when users select a transformed chart.
