export type Candle = { time: number; open: number; high: number; low: number; close: number; volume?: number }
export type Order = { direction: 'Long' | 'Short'; submitted: number; stop: number; target: number }
export type Result = Order & { entry: number; entryIndex: number; exit?: number; exitIndex?: number; reason?: string; ambiguous?: boolean }

export function parseCandles(content: string): Candle[] {
  const [header, ...rows] = content.trim().split(/\r?\n/)
  const format = header?.trim().toLowerCase()
  const hasVolume = format === 'time,open,high,low,close,volume'
  if (!hasVolume && format !== 'time,open,high,low,close') throw new Error('Use time,open,high,low,close with optional volume.')
  if (rows.length < 2 || rows.length > 50_000) throw new Error('Import between 2 and 50,000 candles.')
  let previous = 0
  return rows.map((row, index) => {
    const columns = row.split(',').map(field => field.trim())
    const [stamp, ...prices] = columns
    const [open, high, low, close, volume] = prices.map(Number)
    const date = new Date(stamp)
    const time = date.getTime() / 1000
    if (columns.length !== (hasVolume ? 6 : 5) || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(stamp) ||
        !Number.isSafeInteger(time) || date.toISOString().replace('.000Z', 'Z') !== stamp || time <= previous ||
        prices.slice(0, 4).some(price => price === '' || !Number.isFinite(Number(price))) ||
        low > Math.min(open, close) || high < Math.max(open, close) || (hasVolume && prices[4] && (!Number.isFinite(volume) || volume < 0))) {
      throw new Error('Invalid candle at row ' + (index + 2) + '. Use sorted, unique UTC timestamps and valid OHLC prices.')
    }
    previous = time
    return { time, open, high, low, close, ...(hasVolume && prices[4] ? { volume } : {}) }
  })
}

export function replayOrder(order: Order, revealed: Candle[]): Result | null {
  const entryIndex = order.submitted + 1
  if (entryIndex >= revealed.length) return null
  const entry = revealed[entryIndex].open
  const long = order.direction === 'Long'
  const result: Result = { ...order, entry, entryIndex }
  for (let index = entryIndex; index < revealed.length; index++) {
    const candle = revealed[index]
    const stopGap = long ? candle.open <= order.stop : candle.open >= order.stop
    const targetGap = long ? candle.open >= order.target : candle.open <= order.target
    if (stopGap || targetGap) return {
      ...result, exit: stopGap ? candle.open : order.target, exitIndex: index,
      reason: stopGap ? 'Stop gap' : 'Target at open',
    }
    const stop = long ? candle.low <= order.stop : candle.high >= order.stop
    const target = long ? candle.high >= order.target : candle.low <= order.target
    if (stop || target) return {
      ...result, exit: stop ? order.stop : order.target, exitIndex: index,
      reason: stop ? 'Stop loss' : 'Take profit', ambiguous: stop && target,
    }
  }
  return result
}

export function aggregateCandles(revealed: Candle[], seconds: number): Candle[] {
  const bars: Candle[] = []
  for (const candle of revealed) {
    const date = new Date(candle.time * 1000)
    const monday = 4 * 86400
    const month = date.getUTCMonth()
    const boundary = seconds === -3 ? 0 : seconds === -2 ? Math.floor(month / 3) * 3 : month
    const time = seconds < 0 ? Date.UTC(date.getUTCFullYear(), boundary, 1) / 1000
      : seconds === 604800 ? Math.floor((candle.time - monday) / seconds) * seconds + monday
      : Math.floor(candle.time / seconds) * seconds
    const last = bars.at(-1)
    if (last?.time !== time) bars.push({ ...candle, time })
    else {
      last.high = Math.max(last.high, candle.high)
      last.low = Math.min(last.low, candle.low)
      last.close = candle.close
      if (last.volume !== undefined && candle.volume !== undefined) last.volume += candle.volume
      else delete last.volume
    }
  }
  return bars
}
