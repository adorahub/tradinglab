# TradeLab

TradeLab is a read-only trading journal and historical replay workspace. The
local demo uses stored synthetic trades and requires no credentials.

## Run locally

Use Node 22.12 or newer and Python 3.13 or newer. The application is in
`~/Desktop/tradelab/tradinglab` in this workspace.

```sh
cd ~/Desktop/tradelab/tradinglab
python3 -m venv .venv
.venv/bin/pip install -r backend/requirements.txt
.venv/bin/python -m uvicorn backend.main:app --host 127.0.0.1 --port 8010
```

In a second terminal:

```sh
cd ~/Desktop/tradelab/tradinglab/frontend
npm ci
npm run dev
```

Open <http://localhost:3000>. Backtesting Studio opens with a synthetic
one-minute chart ready to replay. Import your own OHLC CSV with
`time,open,high,low,close` and increasing UTC timestamps to use your market
data. Select **Load demo candles** to return to the built-in dataset.
The journal, calendar and analytics use the synthetic demo dataset. The local API
persists that dataset in `tradelab-demo.sqlite3` by default.

## Checks

From the repository root run `.venv/bin/python -m pytest -q`. From `frontend`,
run `npm run lint`, `npm run typecheck`, `npm test` and `npm run build`.
Install Chromium with `npx playwright install chromium`, or set
`TRADELAB_TEST_BROWSER` to an installed Chrome executable. Run `npm run test:e2e`
with both development servers running.

See [progress](PROGRESS.md), [known issues](KNOWN_ISSUES.md), [deployment](DEPLOYMENT.md)
and [MT5 connector setup](connector/README.md).

## Historical market data

Open **Market Data Center** to import a CSV or Parquet dataset, then select
**Open chart**. CSV timestamps use ISO UTC such as
`2026-01-01T00:00:00Z`. Parquet stores `time` as integer Unix seconds.
Both accept `time,open,high,low,close` with optional `volume`. Choose the
original interval in seconds, and supply contract size, lot step and quote
currency if you want to simulate fills against the dataset.

The provider catalog connects to the public Coinbase Exchange spot API when
the host can reach it. It requires no API key for these public routes. Confirm
the provider terms for your use. This implementation is a private local
workspace. [Coinbase Market Data Terms](https://www.coinbase.com/legal/market_data)

With the API running locally, request a completed UTC range, then inspect the
checkpoint and stored coverage. The example's end date is exclusive.

```sh
curl -fsS 'http://localhost:8010/api/market/catalog?q=BTC-USD'
curl -fsS -X POST 'http://localhost:8010/api/market/jobs' \
  -H 'Content-Type: application/json' \
  --data '{"provider":"coinbase","symbol":"BTC-USD","interval":60,"start":"2026-11-01","end":"2026-11-03"}'
curl -fsS 'http://localhost:8010/api/market/jobs'
curl -fsS 'http://localhost:8010/api/market/datasets'
```

If the vendor connection is unavailable, import an OHLC file obtained from
your authorized provider. A local CSV can also be added without the browser.

```sh
curl -fsS -X POST 'http://localhost:8010/api/market/import?symbol=MY-SYMBOL&interval=60&format_name=csv' \
  --data-binary @/path/to/ohlc.csv
```

Set `TRADELAB_MARKET_DIR` before starting the API to choose where the
DuckDB database and Parquet snapshots are stored. Use one Uvicorn worker.
Restart an existing backend after installing updated requirements.

## Charts, hosted data and live synchronization

**Charts** opens actual downloaded datasets separately from Backtesting
Studio. Both use the same candle renderer and drawing store. Choose a dataset
in Charts, then click **Backtest** to open it with a simulation cursor.
Switching the timeframe does not reveal future candles in Studio.

Choose **Bitstamp** in the Market Data Center provider catalog for official
spot instruments. Download a completed UTC range and select **Open chart**.
Use **Start current sync** to have the local backend poll that direct feed, save
completed candles, and backfill from its checkpoint after a restart. A
historical archive remains available if the quote provider disconnects.
[Bitstamp API](https://www.bitstamp.net/api/)

To reproduce the long BTC/USD archive locally, stop any process writing
to the target DuckDB directory and run the following from the repository.
The archive is a community-maintained Bitstamp mirror. The bulk source is
Zielak (mczielinski), *Bitcoin Historical Data*, Kaggle, with attribution
and share-alike terms documented by the archive publisher. TradeLab skips
zero-volume rows because this source uses flat bars to pad some missing
minutes. Keep these data files outside Git.
[Archive provenance](https://github.com/ff137/bitstamp-btcusd-minute-data#data-quality-and-provenance) ·
[Archive data license](https://github.com/ff137/bitstamp-btcusd-minute-data/blob/main/DATA_LICENSE)

```sh
mkdir -p /tmp/tradelab-history
curl -fL 'https://raw.githubusercontent.com/ff137/bitstamp-btcusd-minute-data/main/data/historical/btcusd_bitstamp_1min_2012-2025.csv.gz' \
  -o /tmp/tradelab-history/bitstamp-bulk.csv.gz
curl -fL 'https://raw.githubusercontent.com/ff137/bitstamp-btcusd-minute-data/main/data/updates/btcusd_bitstamp_1min_latest.csv' \
  -o /tmp/tradelab-history/bitstamp-updates.csv
.venv/bin/python -m backend.archive \
  /tmp/tradelab-history/bitstamp-bulk.csv.gz /tmp/tradelab-history/bitstamp-updates.csv
```

For HistData, select **HistData · Generic ASCII M1** and upload the
extracted CSV. The parser converts fixed EST (UTC−5) to UTC and leaves volume
unknown. Select the matching source for a normalized UTC MT5 or Dukascopy
export. [HistData format and timezone](https://www.histdata.com/f-a-q/) ·
[Dukascopy Historical Data Export](https://www.dukascopy.com/api/data/get/historical-data-export)
