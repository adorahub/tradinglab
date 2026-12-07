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
