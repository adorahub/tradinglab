"""Public, read-only market data adapters. No brokerage credentials or order routes."""

from datetime import datetime, timezone
from functools import lru_cache
from typing import Protocol

import httpx


class MarketProvider(Protocol):
    name: str
    intervals: tuple[int, ...]
    page_size: int

    def discover(self) -> list[dict]: ...
    def candles(self, symbol: str, start: int, end: int, interval: int) -> list[tuple]: ...


class CoinbaseExchange:
    name = "Coinbase Exchange"
    intervals = (60, 300, 900, 3600, 21600, 86400)
    page_size = 290
    _base = "https://api.exchange.coinbase.com"

    @lru_cache(maxsize=2)
    def _discover(self, bucket: int) -> list[dict]:
        response = httpx.get(self._base + "/products", timeout=12)
        response.raise_for_status()
        return [{
            "id": "coinbase:" + row["id"], "symbol": row["id"], "name": row.get("display_name") or row["id"],
            "asset_class": "Crypto spot", "exchange": self.name, "provider": "coinbase",
            "base_currency": row["base_currency"], "quote_currency": row["quote_currency"],
            "contract_size": 1, "tick_size": row.get("quote_increment"),
            "lot_step": row.get("base_increment"), "minimum_lot": row.get("base_min_size"),
            "status": row.get("status"), "timezone": "UTC", "timeframes": self.intervals,
            "earliest_provider_time": None,
        } for row in response.json() if row.get("status") == "online" and not row.get("trading_disabled")]

    def discover(self) -> list[dict]:
        return self._discover(int(datetime.now(timezone.utc).timestamp()) // 900)

    def candles(self, symbol: str, start: int, end: int, interval: int) -> list[tuple]:
        def iso(value):
            return datetime.fromtimestamp(value, timezone.utc).isoformat()

        response = httpx.get(f"{self._base}/products/{symbol}/candles", params={
            "start": iso(start), "end": iso(end), "granularity": interval,
        }, timeout=15)
        response.raise_for_status()
        return [(t, o, h, low, c, v) for t, low, h, o, c, v in response.json() if start <= t < end]

    def quote(self, symbol):
        response = httpx.get(f"{self._base}/products/{symbol}/ticker", timeout=8)
        response.raise_for_status()
        payload = response.json()
        return float(payload["price"]), int(datetime.fromisoformat(payload["time"]).timestamp())


PROVIDERS: dict[str, MarketProvider] = {"coinbase": CoinbaseExchange()}


class Bitstamp:
    name = "Bitstamp"
    intervals = (60, 180, 300, 900, 1800, 3600, 7200, 14400, 21600, 43200, 86400, 259200)
    page_size = 900
    _base = "https://www.bitstamp.net/api/v2"

    def _get(self, path, params=None):
        response = httpx.get(self._base + path, params=params, timeout=8)
        response.raise_for_status()
        return response.json()

    @lru_cache(maxsize=2)
    def _discover(self, bucket):
        result = []
        for row in self._get("/markets/"):
            market = row.get("market_symbol") or row.get("url_symbol")
            if row.get("market_type") != "SPOT" or not market:
                continue
            base, quote = row.get("base_currency"), row.get("counter_currency")
            precision = row.get("base_decimals")
            currency_step = str(10 ** -int(precision)) if precision is not None else None
            result.append({
                "id": "bitstamp:" + market.upper(), "symbol": market.upper(),
                "name": row.get("name") or row.get("description") or market.upper(),
                "asset_class": "Crypto spot", "exchange": self.name, "provider": "bitstamp",
                "base_currency": base, "quote_currency": quote, "contract_size": 1,
                "tick_size": row.get("tick_size"), "lot_step": currency_step,
                "status": row.get("trading"), "timezone": "UTC", "timeframes": self.intervals,
                "earliest_provider_time": None,
            })
        return result

    def discover(self):
        return self._discover(int(datetime.now(timezone.utc).timestamp()) // 900)

    def candles(self, symbol, start, end, interval):
        # Bitstamp gives an end-anchored window. The provider can include the endpoint.
        count = (end - start + interval - 1) // interval
        payload = self._get(f"/ohlc/{symbol.lower()}/", {"step": interval, "limit": count + 1, "end": end - 1,
                                                       "exclude_current_candle": "false"})
        return [(int(row["timestamp"]), row["open"], row["high"], row["low"], row["close"], row["volume"])
                for row in payload["data"]["ohlc"] if start <= int(row["timestamp"]) < end and float(row["volume"]) > 0]

    def quote(self, symbol):
        payload = self._get(f"/ticker/{symbol.lower()}/")
        return float(payload["last"]), int(payload["timestamp"])


PROVIDERS["bitstamp"] = Bitstamp()
