import { expect, test } from 'vitest'
import { aggregateCandles, parseCandles, replayOrder, type Order } from './replay'

const csv = [
  'time,open,high,low,close',
  '2026-11-02T09:00:00Z,10,11,9,10',
  '2026-11-02T09:01:00Z,10,15,6,12',
  '2026-11-02T09:02:00Z,12,30,8,25',
].join('\n')
const candles = parseCandles(csv)
const order: Order = { direction: 'Long', submitted: 0, stop: 8, target: 14 }

test('aggregation uses only revealed candles, including partial higher timeframes', () => {
  expect(aggregateCandles(candles.slice(0, 2), 300)).toEqual([
    { time: candles[0].time, open: 10, high: 15, low: 6, close: 12 },
  ])
  expect(aggregateCandles(candles, 300)[0].high).toBe(30)
})

test('market entry is at the next open and rewind hides later outcomes', () => {
  expect(replayOrder(order, candles.slice(0, 1))).toBeNull()
  expect(replayOrder(order, candles.slice(0, 2))).toMatchObject({
    entry: 10, entryIndex: 1, exit: 8, exitIndex: 1, reason: 'Stop loss', ambiguous: true,
  })
  expect(replayOrder(order, candles.slice(0, 1))).toBeNull()
})

test('a stop gap fills at the adverse opening price', () => {
  expect(replayOrder(order, [candles[0], { ...candles[1], open: 7 }])).toMatchObject({ exit: 7, reason: 'Stop gap' })
})

test('invalid OHLC, duplicate timestamps and impossible dates are rejected', () => {
  expect(() => parseCandles(csv.replace(',15,6,12', ',9,6,12'))).toThrow(/row 3/)
  expect(() => parseCandles(csv.replace('09:01:00', '09:00:00'))).toThrow(/row 3/)
  expect(() => parseCandles(csv.replace('11-02', '11-31'))).toThrow(/row 2/)
})
