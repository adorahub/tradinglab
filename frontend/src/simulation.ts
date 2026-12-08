import type { Candle, Order } from './replay'

export type Instrument = { symbol: string; contract: number; step: number; currency: string }
export const instruments: Instrument[] = [
  { symbol: 'Custom', contract: 1, step: 0.01, currency: 'Quote' },
  { symbol: 'EUR/USD', contract: 100000, step: 0.01, currency: 'USD' },
  { symbol: 'GBP/JPY', contract: 100000, step: 0.01, currency: 'JPY' },
  { symbol: 'XAU/USD', contract: 100, step: 0.01, currency: 'USD' },
  { symbol: 'Index CFD', contract: 1, step: 0.01, currency: 'Quote' },
]
export type EntryType = 'Market' | 'Limit' | 'Stop'
export type Sizing = 'Lots' | 'Money' | 'Percent'
export type Costs = { spread: number; commission: number; slippage: number }
export type Adjustment = { index: number; type: 'breakeven' | 'close'; fraction?: number }
export type SimOrder = Order & { id?: string; cancelledAt?: number; type: EntryType; trigger: number; lots: number; instrument: Instrument; costs: Costs; adjustments: Adjustment[] }
type Fill = { index: number; price: number; lots: number; pnl: number; reason: string }
export type Simulation = {
  entry: number; entryIndex: number; remaining: number; stop: number; risk: number; pnl: number;
  fills: Fill[]; exit?: number; exitIndex?: number; reason?: string; ambiguous: boolean
}

export function sizeLots(mode: Sizing, amount: number, balance: number, reference: number, stop: number, instrument: Instrument, costs: Costs) {
  const perLot = (Math.abs(reference - stop) + costs.spread + 2 * costs.slippage) * instrument.contract + 2 * costs.commission
  const raw = mode === 'Lots' ? amount : (mode === 'Money' ? amount : balance * amount / 100) / perLot
  const lots = +(Math.floor(raw / instrument.step + 1e-9) * instrument.step).toFixed(8)
  return Number.isFinite(lots) && lots > 0 ? lots : 0
}

export function simulate(order: SimOrder, revealed: Candle[]): Simulation | null {
  const sign = order.direction === 'Long' ? 1 : -1
  const { spread, slippage, commission } = order.costs
  const half = spread / 2
  const contract = order.instrument.contract
  let run: Simulation | null = null
  let nextAdjustment = 0
  const close = (price: number, lots: number, index: number, reason: string) => {
    if (!run) return
    const pnl = sign * (price - run.entry) * lots * contract - 2 * commission * lots
    run.fills.push({ index, price, lots, pnl, reason })
    run.pnl += pnl
    run.remaining = +(run.remaining - lots).toFixed(8)
    if (run.remaining <= 0) Object.assign(run, { exit: price, exitIndex: index, reason })
  }
  const end = Math.min(revealed.length, (order.cancelledAt ?? Infinity) + 1)
  for (let index = order.submitted + 1; index < end; index++) {
    const candle = revealed[index]
    const open = candle.open + sign * half
    const high = candle.high + sign * half
    const low = candle.low + sign * half
    let intrabarEntry = false
    if (!run) {
      let entry: number
      const favorable = sign === 1 ? low : high
      const adverse = sign === 1 ? high : low
      if (order.type === 'Market') entry = open + sign * slippage
      else if (order.type === 'Limit') {
        if (sign * (favorable - order.trigger) > 0) continue
        intrabarEntry = sign * (open - order.trigger) > 0
        entry = intrabarEntry ? order.trigger : open
      } else {
        if (sign * (adverse - order.trigger) < 0) continue
        intrabarEntry = sign * (open - order.trigger) < 0
        entry = (intrabarEntry ? order.trigger : open) + sign * slippage
      }
      const risk = (Math.max(0, sign * (entry - order.stop)) + slippage) * contract * order.lots + 2 * commission * order.lots
      run = { entry, entryIndex: index, risk, remaining: order.lots, stop: order.stop, fills: [], pnl: 0, ambiguous: false }
    }
    const exitOpen = candle.open - sign * half
    const negative = (sign === 1 ? candle.low : candle.high) - sign * half
    const positive = (sign === 1 ? candle.high : candle.low) - sign * half
    const stop = sign * (negative - run.stop) <= 0
    const target = sign * (positive - order.target) >= 0
    if (!intrabarEntry && sign * (exitOpen - run.stop) <= 0) close(exitOpen - sign * slippage, run.remaining, index, 'Stop gap')
    else if (!intrabarEntry && sign * (exitOpen - order.target) >= 0) close(order.target, run.remaining, index, 'Target at open')
    else if (stop) {
      run.ambiguous = target || intrabarEntry
      close(run.stop - sign * slippage, run.remaining, index, 'Stop loss')
    } else if (target && !intrabarEntry) close(order.target, run.remaining, index, 'Take profit')
    if (run.exitIndex !== undefined) break
    while (nextAdjustment < order.adjustments.length && order.adjustments[nextAdjustment].index <= index) {
      const change = order.adjustments[nextAdjustment++]
      if (change.index !== index) continue
      if (change.type === 'breakeven') {
        const breakeven = run.entry + sign * (slippage + 2 * commission / contract)
        run.stop = sign === 1 ? Math.max(run.stop, breakeven) : Math.min(run.stop, breakeven)
      } else {
        const fraction = change.fraction ?? 1
        const units = Math.floor((run.remaining * fraction / order.instrument.step) + 1e-9)
        const lots = fraction === 1 ? run.remaining : +(units * order.instrument.step).toFixed(8)
        if (lots > 0) close(candle.close - sign * (half + slippage), lots, index, fraction === 1 ? 'Manual close' : 'Partial close')
      }
      if (run.exitIndex !== undefined) break
    }
    if (run.exitIndex !== undefined) break
  }
  return run
}
