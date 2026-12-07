import type { Candle } from './replay'

export function heikinAshi(source: Candle[]): Candle[] {
  const output: Candle[] = []
  for (const candle of source) {
    const previous = output.at(-1)
    const open = previous ? (previous.open + previous.close) / 2 : (candle.open + candle.close) / 2
    const close = (candle.open + candle.high + candle.low + candle.close) / 4
    output.push({ ...candle, open, close, high: Math.max(candle.high, open, close), low: Math.min(candle.low, open, close) })
  }
  return output
}

export function movingAverage(source: Candle[], period: number, exponential = false) {
  if (!Number.isInteger(period) || period < 2) return []
  let sum = 0
  let previous = 0
  const values: { time: number; value: number }[] = []
  for (const [index, candle] of source.entries()) {
    sum += candle.close
    if (index >= period) sum -= source[index - period].close
    if (index < period - 1) continue
    const value = exponential && index >= period
      ? previous + (candle.close - previous) * 2 / (period + 1)
      : sum / period
    values.push({ time: candle.time, value })
    previous = value
  }
  return values
}
