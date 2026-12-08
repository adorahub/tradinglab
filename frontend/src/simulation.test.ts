import { expect, test } from 'vitest'
import { aggregateCandles, type Candle } from './replay'
import { instruments, simulate, sizeLots, type SimOrder } from './simulation'

const costs = { spread: 0, commission: 0, slippage: 0 }
const candles: Candle[] = [
  { time: 1700000000, open: 100, high: 103, low: 98, close: 100 },
  { time: 1700000060, open: 100, high: 104, low: 99, close: 103 },
  { time: 1700000120, open: 100, high: 121, low: 79, close: 95 },
]
const order: SimOrder = { submitted: 0, direction: 'Long', stop: 80, target: 120, type: 'Market', trigger: 100, lots: 2, instrument: instruments[0], costs, adjustments: [] }

test('percentage and fixed risk sizing use contract size and round down', () => {
  expect(sizeLots('Percent', 1, 10000, 1.2, 1.199, instruments[1], costs)).toBe(1)
  expect(sizeLots('Money', 75, 10000, 100, 80, instruments[0], { ...costs, commission: 1 })).toBe(3.4)
  expect(sizeLots('Lots', 0.015, 10000, 100, 80, instruments[0], costs)).toBe(0.01)
})

test('partial close and breakeven are bounded by revealed candles', () => {
  const adjusted: SimOrder = { ...order, adjustments: [{ index: 1, type: 'close', fraction: 0.5 }, { index: 1, type: 'breakeven' }] }
  expect(simulate(adjusted, candles.slice(0, 1))).toBeNull()
  expect(simulate(adjusted, candles.slice(0, 2))).toMatchObject({ remaining: 1, stop: 100, pnl: 3 })
  expect(simulate(adjusted, candles)).toMatchObject({ remaining: 0, pnl: 3, risk: 40, reason: 'Stop gap' })
})

test('pending entry does not award an unordered same-candle target', () => {
  const pending: SimOrder = { ...order, type: 'Limit', trigger: 98, stop: 96, target: 103 }
  expect(simulate(pending, candles.slice(0, 2))).toBeNull()
  expect(simulate(pending, candles)).toMatchObject({ entry: 98, reason: 'Stop loss', ambiguous: true })
  const safe = [...candles.slice(0, 2), { ...candles[2], low: 97 }]
  expect(simulate(pending, safe)).toMatchObject({ entry: 98, remaining: 2, fills: [] })
})

test('spread, slippage and per-side commission affect entry risk and realized P&L', () => {
  const priced = { ...order, costs: { spread: 2, commission: 1, slippage: 1 } }
  expect(simulate(priced, candles)).toMatchObject({ entry: 102, exit: 79, pnl: -50, risk: 50 })
})

test('calendar-month aggregation never includes an unrevealed row', () => {
  const early = { ...candles[0], time: Date.UTC(2026, 0, 31, 23, 59) / 1000 }
  const late = { ...candles[2], time: Date.UTC(2026, 1, 1) / 1000 }
  expect(aggregateCandles([early], -1)[0].high).toBe(103)
  expect(aggregateCandles([early, late], -1).map(c => c.high)).toEqual([103, 121])
})

test('pending cancellation applies only at the recorded replay position', () => {
  const pending: SimOrder = { ...order, type: 'Limit', trigger: 98, stop: 96, target: 103, cancelledAt: 1 }
  expect(simulate(pending, candles)).toBeNull()
  expect(simulate({ ...pending, cancelledAt: undefined }, candles)?.entry).toBe(98)
})
