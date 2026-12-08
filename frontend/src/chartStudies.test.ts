import { expect, test } from 'vitest'
import { heikinAshi, movingAverage } from './chartStudies'
import { aggregateCandles, parseCandles } from './replay'

const source = parseCandles([
  'time,open,high,low,close,volume',
  '2026-01-01T00:00:00Z,8,12,6,10,2',
  '2026-01-01T00:01:00Z,10,14,7,12,5',
  '2026-01-01T00:02:00Z,12,19,11,18,100',
].join('\n'))

test('studies are prefix-stable and transformed bars preserve inputs', () => {
  expect(movingAverage(source, 2).map(item => item.value)).toEqual([11, 15])
  expect(movingAverage(source, 2, true).map(item => item.value)).toEqual([11, 11 + 14 / 3])
  expect(heikinAshi(source.slice(0, 2))).toEqual(heikinAshi(source).slice(0, 2))
  expect(heikinAshi(source)[0].close).toBe(9)
  expect(source[0].close).toBe(10)
})

test('aggregation only sums compatible revealed volume', () => {
  expect(aggregateCandles(source.slice(0, 2), 300)[0]).toMatchObject({ open: 8, high: 14, low: 6, close: 12, volume: 7 })
  const mixed = [...source.slice(0, 1), { ...source[1], volume: undefined }]
  expect(aggregateCandles(mixed, 300)[0].volume).toBeUndefined()
})
