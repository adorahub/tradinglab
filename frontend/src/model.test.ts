import { expect, test } from 'vitest'
import { breakdown, summarize, type Trade } from './model'

function trade(id: number, gross_cents: number, costs_cents: number): Trade {
  return { id, gross_cents, costs_cents, closed_at: '2026-11-0' + id + 'T10:00:00Z', symbol: 'GBPUSD', session: 'London', side: 'Buy', holding_minutes: 30 }
}

test('metrics use net outcomes and include breakeven trades in win rate', () => {
  const trades = [trade(1, 1200, 200), trade(2, -400, 100), trade(3, 100, 100)]
  const summary = summarize(trades, 100)
  expect(summary).toMatchObject({
    total: 5, wins: 1, losses: 1, breakeven: 1, profitFactor: 2,
    costs: 4, drawdown: 5, averageDuration: 30, averageWin: 10, averageLoss: -5,
  })
  expect(summary.winRate).toBeCloseTo(100 / 3)
  expect(summary.expectancy).toBeCloseTo(5 / 3)
  expect(summary.points.map(point => point.value)).toEqual([110, 105, 105])
  expect(breakdown(trades, 'symbol')).toEqual([['GBPUSD', { count: 3, pnl: 5 }]])
})

test('ratio denominators with no observations return null', () => {
  expect(summarize([])).toMatchObject({ count: 0, winRate: null, expectancy: null, profitFactor: null, drawdown: 0 })
  expect(summarize([trade(1, 500, 50)]).profitFactor).toBeNull()
})
