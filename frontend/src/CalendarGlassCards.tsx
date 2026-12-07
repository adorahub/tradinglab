// From Uiverse.io by codebykay101 - https://uiverse.io/codebykay101/ugly-lion-23
// MIT License, Copyright (c) codebykay101 (CodeByKay)

import { useState, type CSSProperties } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { money } from './model'
import './calendar-glass-cards.css'

type CalendarDay = { date: string; count: number; pnl: number }

const GROUP_SIZE = 3
const rotations = [-15, 5, 25]
const weekday = new Intl.DateTimeFormat('en', { weekday: 'short', timeZone: 'UTC' })

export default function CalendarGlassCards({ days, selected, onSelect }: {
  days: CalendarDay[]
  selected: string
  onSelect: (date: string) => void
}) {
  const [group, setGroup] = useState(() => Math.floor(Math.max(0, days.findIndex(day => day.date === selected)) / GROUP_SIZE))
  const start = group * GROUP_SIZE
  const visible = days.slice(start, start + GROUP_SIZE)

  function chooseDay(date: string) {
    const index = days.findIndex(day => day.date === date)
    if (index < 0) return
    setGroup(Math.floor(index / GROUP_SIZE))
    onSelect(date)
  }

  return <div className="calendar-glass">
    <div className="calendar-glass__controls">
      <div className="calendar-glass__range">
        <button className="icon" aria-label="Previous group of days" disabled={start === 0} onClick={() => setGroup(group - 1)}><ChevronLeft size={17} /></button>
        <span aria-live="polite">Days {start + 1}–{start + visible.length}</span>
        <button className="icon" aria-label="Next group of days" disabled={start + visible.length >= days.length} onClick={() => setGroup(group + 1)}><ChevronRight size={17} /></button>
      </div>
      <select aria-label="Choose a trading day" value={selected} onChange={event => chooseDay(event.target.value)}>
        <option value="" disabled>Choose day</option>
        {days.map(day => <option key={day.date} value={day.date}>
          {weekday.format(new Date(day.date))} {Number(day.date.slice(-2))}
        </option>)}
      </select>
    </div>
    <div className="calendar-glass__stack" role="group" aria-label="Trading day cards">
      {visible.map((day, index) => {
        const name = weekday.format(new Date(day.date)) + ' ' + Number(day.date.slice(-2))
        const tradeCount = day.count + (day.count === 1 ? ' trade' : ' trades')
        return <button key={day.date} type="button" className="calendar-glass__card"
          style={{ '--glass-rotation': rotations[index] + 'deg' } as CSSProperties}
          aria-label={name + ', ' + tradeCount} aria-pressed={day.date === selected}
          onClick={() => onSelect(day.date)}>
          <span className="calendar-glass__metric">
            <strong className="numeric">{day.count > 0 ? money(day.pnl, true) : '—'}</strong>
            <small>{day.count > 0 ? tradeCount : 'No trades'}</small>
          </span>
          <span className="calendar-glass__label">{name}</span>
        </button>
      })}
    </div>
  </div>
}
