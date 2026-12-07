export type Trade = {
  id: number
  closed_at: string
  symbol: string
  session: string
  side: 'Buy' | 'Sell'
  gross_cents: number
  costs_cents: number
  holding_minutes: number
  execution?: {
    entered_at: string
    entry_origin: string
    execution_mode: string | null
    entry_price: string
    exit_price: string
    stop_loss: string
    take_profit: string
    lots: number
    initial_risk_cents: number
    planned_rr: number
    exit_reason: string
  }
}

export type Workspace = {
  environment: 'demo'
  currency: string
  timezone: string
  starting_balance: number
  trades: Trade[]
}

export const net = (trade: Trade) => (trade.gross_cents - trade.costs_cents) / 100

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
export function money(value: number, signed = false) {
  return (signed && value > 0 ? '+' : '') + usd.format(value)
}

export function summarize(trades: Trade[], startingBalance = 0) {
  const startingCents = Math.round(startingBalance * 100)
  let total = 0, wins = 0, losses = 0, positive = 0, negative = 0, peak = startingCents, drawdown = 0
  let costs = 0, duration = 0
  const days = new Map<string, number>()
  for (const trade of trades) {
    const pnl = trade.gross_cents - trade.costs_cents
    total += pnl
    costs += trade.costs_cents
    duration += trade.holding_minutes
    if (pnl > 0) { wins++; positive += pnl }
    if (pnl < 0) { losses++; negative -= pnl }
    peak = Math.max(peak, startingCents + total)
    drawdown = Math.max(drawdown, peak - startingCents - total)
    days.set(trade.closed_at.slice(0, 10), (startingCents + total) / 100)
  }
  return {
    total: total / 100, wins, losses, costs: costs / 100, drawdown: drawdown / 100, count: trades.length,
    breakeven: trades.length - wins - losses,
    winRate: trades.length ? (wins / trades.length) * 100 : null,
    profitFactor: negative ? positive / negative : null,
    expectancy: trades.length ? total / trades.length / 100 : null,
    averageWin: wins ? positive / wins / 100 : null,
    averageLoss: losses ? -negative / losses / 100 : null,
    averageDuration: trades.length ? duration / trades.length : null,
    points: [...days].map(([time, value]) => ({ time, value })),
  }
}

export function breakdown(trades: Trade[], field: 'symbol' | 'session') {
  const totals = new Map<string, { count: number; pnl: number }>()
  for (const trade of trades) {
    const key = trade[field]
    const current = totals.get(key) ?? { count: 0, pnl: 0 }
    totals.set(key, { count: current.count + 1, pnl: current.pnl + trade.gross_cents - trade.costs_cents })
  }
  return [...totals].sort((a, b) => b[1].pnl - a[1].pnl).map(([name, row]) => [name, { count: row.count, pnl: row.pnl / 100 }] as const)
}
