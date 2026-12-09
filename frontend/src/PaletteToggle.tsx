import { Palette } from 'lucide-react'
import { useId, useRef, useState } from 'react'

const storageKey = 'tradelab.palette'
type ColorPalette = 'ocean' | 'neutral'

const savedPalette = localStorage.getItem(storageKey)
document.documentElement.dataset.palette = savedPalette === 'neutral' ? 'neutral' : 'ocean'

const options = [
  { name: 'Ocean', value: 'ocean', swatches: ['#0A2538', '#1A5A7E', '#6F9DB5', '#A8DCF4', '#E9EEF1'] },
  { name: 'Neutral', value: 'neutral', swatches: ['#171717', '#57525e', '#a8a3ae', '#d5d4d9', '#f8f8fa'] },
] as const

export default function PaletteToggle() {
  const [palette, setPalette] = useState(() => document.documentElement.dataset.palette)
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const trigger = useRef<HTMLButtonElement>(null)

  function selectPalette(next: ColorPalette) {
    document.documentElement.dataset.palette = next
    localStorage.setItem(storageKey, next)
    setPalette(next)
    setOpen(false)
    trigger.current?.focus()
  }

  return <div className="palette-picker" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
  }} onKeyDown={event => {
    if (event.key !== 'Escape' || !open) return
    event.stopPropagation()
    setOpen(false)
    trigger.current?.focus()
  }}>
    <button ref={trigger} type="button" className="palette-toggle" aria-expanded={open}
      aria-label="Colors" aria-controls={panelId} onClick={() => setOpen(!open)}>
      <Palette size={17} aria-hidden="true" /> <span>Colors</span>
    </button>
    <div className="palette-options" id={panelId} hidden={!open}>
      {options.map(({ name, value, swatches }) => (
        <button type="button" key={value} aria-pressed={palette === value} onClick={() => selectPalette(value)}>
          {name}
          <span aria-hidden="true" className="palette-swatches">
            {swatches.map(color => <i key={color} style={{ background: color }} />)}
          </span>
        </button>
      ))}
    </div>
  </div>
}
