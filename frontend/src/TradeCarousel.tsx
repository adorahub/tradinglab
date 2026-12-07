import { useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { money, net, type Trade } from './model'

export default function TradeCarousel({ trades, timezone }: { trades: Trade[]; timezone: string }) {
  const [index, setIndex] = useState(0)
  const [direction, setDirection] = useState(1)
  const pointer = useRef<{ x: number; y: number } | null>(null)
  const total = trades.length
  if (!total) return <div className="empty">No closed trades on this date.</div>
  const active = index % total
  const trade = trades[active]
  const execution = trade.execution
  const pnl = net(trade)
  const outcome = pnl > 0 ? 'Profit' : pnl < 0 ? 'Loss' : 'Breakeven'
  const style = pnl > 0 ? 'positive' : pnl < 0 ? 'negative' : ''
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, dateStyle: 'medium', timeStyle: 'short' })
  const formatTime = (stamp?: string) => stamp ? time.format(new Date(stamp)) : 'Unknown'
  const risk = execution?.initial_risk_cents
  const origin = execution?.entry_origin
  const items = [
    ['Entry method', origin === 'Market order' ? execution?.execution_mode ?? origin : origin ? 'Triggered ' + origin : null],
    ['Entry time', formatTime(execution?.entered_at)],
    ['Entry price', execution?.entry_price],
    ['Exit reason', execution?.exit_reason],
    ['Exit time', formatTime(trade.closed_at)],
    ['Exit price', execution?.exit_price],
    ['Initial stop loss', execution?.stop_loss],
    ['Initial take profit', execution?.take_profit],
    ['Position size', execution?.lots != null ? execution.lots + ' lots' : null],
    ['Initial risk', risk != null && risk > 0 ? money(risk / 100) : null],
    ['Planned risk-to-reward', execution?.planned_rr != null ? '1:' + execution.planned_rr.toFixed(2) : null],
    ['Realized R', risk != null && risk > 0 ? (pnl * 100 / risk).toFixed(2) + 'R' : null],
  ]

  function move(step: number) {
    if (total < 2) return
    setDirection(step)
    setIndex(current => (current % total + step + total) % total)
  }

  return <div className="trade-carousel" role="region" aria-label="Calendar trade cards"
    onKeyDown={event => {
      if (total < 2 || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return
      event.preventDefault()
      move(event.key === 'ArrowLeft' ? -1 : 1)
    }}>
    <div className="carousel-controls">
      <button className="icon" aria-label="Previous trade" disabled={total < 2} onClick={() => move(-1)}><ChevronLeft size={19} /></button>
      <span aria-live="polite">Trade {active + 1} of {total}</span>
      <button className="icon" aria-label="Next trade" disabled={total < 2} onClick={() => move(1)}><ChevronRight size={19} /></button>
    </div>
    <div className="carousel-viewport"
      onPointerDown={event => {
        if (total < 2 || event.button !== 0) return
        pointer.current = { x: event.clientX, y: event.clientY }
        event.currentTarget.setPointerCapture(event.pointerId)
      }}
      onPointerUp={event => {
        const start = pointer.current
        pointer.current = null
        if (!start) return
        const dx = event.clientX - start.x
        const dy = event.clientY - start.y
        if (Math.abs(dx) >= 45 && Math.abs(dx) > Math.abs(dy)) move(dx < 0 ? 1 : -1)
      }}
      onPointerCancel={() => { pointer.current = null }}>
      <article className={'calendar-trade-card ' + (direction < 0 ? 'slide-from-left' : 'slide-from-right')} key={trade.id} aria-label={trade.symbol + ' trade ' + trade.id}>
        <header>
          <div><h3>{trade.symbol}</h3><p>{trade.side} · {trade.session} session</p></div>
          <div className={style}><strong className="numeric">{money(pnl, true)}</strong><p>{outcome}</p></div>
        </header>
        <dl className="calendar-trade-fields">{items.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? 'Unknown'}</dd></div>)}</dl>
      </article>
    </div>
    {total > 1 && <div className="carousel-dots" aria-label="Choose trade">{trades.map((item, position) =>
      <button type="button" key={item.id} aria-label={'Show trade ' + (position + 1)} aria-current={position === active ? 'true' : undefined}
        onClick={() => { setDirection(position >= active ? 1 : -1); setIndex(position) }}><span /></button>
    )}</div>}
  </div>
}
