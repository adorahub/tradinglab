import type { Candle } from './replay'

export const DEMO_DATASET_ID = 'synthetic-studio-v2'
export const DEMO_DATASET_NAME = 'Synthetic demo candles'
export const DEMO_START = 79

const start = Date.UTC(2026, 10, 2, 9) / 1000

function makeDemoCandles(): Candle[] {
  let seed = 62117
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const regimes = [
    { bars: 26, drift: -4, volatility: 27 },
    { bars: 19, drift: 1, volatility: 13 },
    { bars: 28, drift: 9, volatility: 37 },
    { bars: 38, drift: -2, volatility: 22 },
    { bars: 42, drift: -10, volatility: 40 },
    { bars: 50, drift: 5, volatility: 32 },
    { bars: 47, drift: 0, volatility: 16 },
    { bars: 54, drift: -3, volatility: 36 },
    { bars: 56, drift: 6, volatility: 24 },
  ]
  const candles: Candle[] = []
  let previousClose = 10235
  for (const { bars, drift, volatility } of regimes) {
    for (let index = 0; index < bars; index++) {
      const open = previousClose
      const impulse = random() < 0.07 ? 2.4 : 1
      const close = open + Math.round(drift + (random() + random() - 1) * volatility * impulse)
      const high = Math.max(open, close) + Math.round(random() ** 2 * volatility * 0.7)
      const low = Math.min(open, close) - Math.round(random() ** 2 * volatility * 0.7)
      candles.push({ time: start + candles.length * 60, open: open / 100, high: high / 100, low: low / 100, close: close / 100 })
      previousClose = close
    }
  }
  return candles
}

export const demoCandles = makeDemoCandles()
