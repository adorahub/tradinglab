import { useEffect, useRef, useState, type PointerEvent } from 'react'

export type Point = { time: number; price: number }
const tools = ['Trendline', 'Extended trendline', 'Arrow', 'Brush', 'Highlight', 'Horizontal line', 'Horizontal ray', 'Vertical line', 'Rectangle', 'Rotated rectangle', 'Fib retracement', 'Fib extension', 'Fib fan', 'Parallel channel', 'Long position', 'Short position', 'Measurement', 'Price range', 'Date range', 'Text'] as const
type Tool = typeof tools[number]
export type Drawing = { id: string; kind: Tool; a: Point; b: Point; color: string; text: string; locked: boolean; hidden: boolean; ratio?: number; channelWidth?: number; stroke?: number; opacity?: number; dash?: string; points?: Point[]; timeframe?: number }
export type Projection = {
  toScreen: (point: Point) => { x: number; y: number } | null
  fromScreen: (x: number, y: number, magnet: boolean) => Point | null
}

export default function Drawings({ projection, storageKey, timeframe }: { projection: Projection | null; storageKey: string; timeframe: number }) {
  const [drawings, setDrawings] = useState<Drawing[]>(() => {
    try { return JSON.parse(localStorage.getItem(storageKey) ?? '[]') } catch { return [] }
  })
  const [tool, setTool] = useState<Tool | 'Pointer'>('Pointer')
  const [magnet, setMagnet] = useState(false)
  const [selected, setSelected] = useState('')
  const [draft, setDraft] = useState<Drawing | null>(null)
  const [history, setHistory] = useState<{ past: Drawing[][]; future: Drawing[][] }>({ past: [], future: [] })
  const drag = useRef<{ drawing: Drawing; origin: Point; mode: 'new' | 'move' | 'a' | 'b' } | null>(null)
  const latest = useRef<Drawing | null>(null)
  const canvas = useRef<SVGSVGElement>(null)
  const active = drawings.find(item => item.id === selected)

  useEffect(() => {
    try { localStorage.setItem(storageKey, JSON.stringify(drawings)) } catch { /* Quota can be unavailable. */ }
  }, [drawings, storageKey])

  function commit(next: Drawing[]) {
    setHistory(previous => ({ past: [...previous.past.slice(-49), drawings], future: [] }))
    setDrawings(next)
  }

  function undo() {
    const previous = history.past.at(-1)
    if (!previous) return
    setHistory({ past: history.past.slice(0, -1), future: [drawings, ...history.future] })
    setDrawings(previous)
  }

  function redo() {
    const next = history.future[0]
    if (!next) return
    setHistory({ past: [...history.past, drawings], future: history.future.slice(1) })
    setDrawings(next)
  }

  function point(event: PointerEvent<SVGElement>) {
    const rect = canvas.current?.getBoundingClientRect()
    return rect && projection?.fromScreen(event.clientX - rect.left, event.clientY - rect.top, magnet)
  }

  function begin(event: PointerEvent<SVGElement>, drawing?: Drawing, mode: 'move' | 'a' | 'b' = 'move') {
    if (event.button !== 0) return
    const coordinate = point(event)
    if (!coordinate) return
    if (drawing) event.stopPropagation()
    if (drawing && tool === 'Pointer') {
      setSelected(drawing.id)
      if (drawing.locked) return
      drag.current = { drawing, origin: coordinate, mode }
    } else if (tool !== 'Pointer') {
      const item: Drawing = { id: crypto.randomUUID(), kind: tool, a: coordinate, b: coordinate, color: '#6f93ff', text: 'Note', locked: false, hidden: false,
        ...(tool === 'Brush' || tool === 'Highlight' ? { points: [coordinate], stroke: tool === 'Highlight' ? 12 : 3, opacity: tool === 'Highlight' ? 0.28 : 1 } : {}) }
      drag.current = { drawing: item, origin: coordinate, mode: 'new' }
    } else return
    const item = drag.current.drawing
    latest.current = item
    setDraft(item)
    canvas.current?.setPointerCapture(event.pointerId)
  }

  function move(event: PointerEvent<SVGElement>) {
    const current = drag.current
    const coordinate = point(event)
    if (!current || !coordinate) return
    const { drawing, origin, mode } = current
    const translate = (p: Point) => ({ time: p.time + coordinate.time - origin.time, price: p.price + coordinate.price - origin.price })
    const points = latest.current?.points
    const next = mode === 'move' ? { ...drawing, a: translate(drawing.a), b: translate(drawing.b), points: drawing.points?.map(translate) }
      : mode === 'a' ? { ...drawing, a: coordinate } : {
        ...drawing, b: coordinate, points: points && points.length < 600 ? [...points, coordinate] : points,
      }
    latest.current = next
    setDraft(next)
  }

  function end() {
    const item = latest.current
    const current = drag.current
    if (item && current && (item !== current.drawing || current.mode === 'new')) {
      commit(current.mode === 'new' ? [...drawings, item] : drawings.map(drawing => drawing.id === item.id ? item : drawing))
      setSelected(item.id)
      setTool('Pointer')
    }
    drag.current = null
    latest.current = null
    setDraft(null)
  }

  function update(patch: Partial<Drawing>) {
    commit(drawings.map(drawing => drawing.id === selected ? { ...drawing, ...patch } : drawing))
  }

  function shape(item: Drawing) {
    if (item.hidden || !projection || (item.timeframe !== undefined && item.timeframe !== timeframe)) return
    const a = projection.toScreen(item.a)
    const b = projection.toScreen(item.b)
    if (!a || !b) return
    const left = Math.min(a.x, b.x), width = Math.max(1, Math.abs(a.x - b.x))
    const top = Math.min(a.y, b.y), height = Math.max(1, Math.abs(a.y - b.y))
    const line = (x1: number | string, y1: number | string, x2: number | string, y2: number | string) => <line x1={x1} y1={y1} x2={x2} y2={y2} />
    let graphic
    switch (item.kind) {
      case 'Extended trendline': {
        const span = canvas.current?.clientWidth ?? 0
        const slope = (b.y - a.y) / (b.x - a.x)
        graphic = Math.abs(b.x - a.x) < 1 ? line(a.x, 0, a.x, '100%')
          : line(0, a.y - slope * a.x, span, a.y + slope * (span - a.x))
        break
      }
      case 'Arrow': {
        const angle = Math.atan2(b.y - a.y, b.x - a.x)
        const wing = (offset: number) => line(b.x, b.y, b.x - 12 * Math.cos(angle + offset), b.y - 12 * Math.sin(angle + offset))
        graphic = <>{line(a.x, a.y, b.x, b.y)}{wing(.45)}{wing(-.45)}</>
        break
      }
      case 'Brush':
      case 'Highlight': {
        const points = item.points?.map(projection.toScreen).filter(point => point !== null) ?? []
        graphic = <polyline points={points.map(point => point.x + ',' + point.y).join(' ')} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        break
      }
      case 'Rotated rectangle': {
        const length = Math.max(2, Math.hypot(b.x - a.x, b.y - a.y))
        const angle = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI
        const thickness = Math.max(12, length * .35)
        graphic = <rect x={a.x} y={a.y - thickness / 2} width={length} height={thickness}
          transform={'rotate(' + angle + ' ' + a.x + ' ' + a.y + ')'} fill={item.color} fillOpacity=".13" />
        break
      }
      case 'Fib fan':
        graphic = [0.382, 0.5, 0.618].map(level => <g key={level}>{line(a.x, a.y, b.x, a.y + (b.y - a.y) * level)}</g>)
        break
      case 'Price range':
        graphic = <>{line(a.x, a.y, a.x, b.y)}<text x={a.x + 6} y={b.y}>{(item.b.price - item.a.price).toPrecision(4)}</text></>
        break
      case 'Date range':
        graphic = <>{line(a.x, a.y, b.x, a.y)}<text x={left + 4} y={a.y - 5}>{Math.round(Math.abs(item.b.time - item.a.time) / 60)} min</text></>
        break
      case 'Horizontal line': graphic = line(0, a.y, '100%', a.y); break
      case 'Horizontal ray': graphic = line(a.x, a.y, b.x < a.x ? 0 : '100%', a.y); break
      case 'Vertical line': graphic = line(a.x, 0, a.x, '100%'); break
      case 'Rectangle': graphic = <rect x={left} y={top} width={width} height={height} fill={item.color} fillOpacity=".13" />; break
      case 'Fib retracement':
      case 'Fib extension': {
        const levels = item.kind === 'Fib retracement' ? [0, .236, .382, .5, .618, .786, 1] : [1, 1.272, 1.618, 2, 2.618]
        graphic = levels.map(ratio => {
          const y = a.y + (b.y - a.y) * ratio
          return <g key={ratio}>{line(left, y, left + width, y)}<text x={left + 4} y={y - 3}>{ratio}</text></g>
        })
        break
      }
      case 'Parallel channel': {
        const shifted = item.channelWidth ? projection.toScreen({ ...item.a, price: item.a.price + item.channelWidth }) : null
        const gap = shifted ? a.y - shifted.y : Math.max(12, height * .35)
        graphic = <>{line(a.x, a.y, b.x, b.y)}{line(a.x, a.y - gap, b.x, b.y - gap)}</>
        break
      }
      case 'Long position':
      case 'Short position': {
        const long = item.kind === 'Long position'
        const gap = Math.max(12, height)
        const upper = long ? gap * (item.ratio ?? 1) : gap
        const lower = long ? gap : gap * (item.ratio ?? 1)
        graphic = <><rect x={left} y={a.y - upper} width={width} height={upper} fill={long ? '#39cfa7' : '#f58494'} fillOpacity=".22" />
          <rect x={left} y={a.y} width={width} height={lower} fill={long ? '#f58494' : '#39cfa7'} fillOpacity=".22" />
          {line(left, a.y, left + width, a.y)}<text x={left + 4} y={a.y - 4}>{long ? 'Long' : 'Short'}</text></>
        break
      }
      case 'Measurement': graphic = <>{line(a.x, a.y, b.x, b.y)}<text x={b.x + 6} y={b.y - 4}>{(item.b.price - item.a.price).toPrecision(4)} · {Math.round(Math.abs(item.b.time - item.a.time) / 60)} min</text></>; break
      case 'Text': graphic = <text x={a.x} y={a.y}>{item.text}</text>; break
      default: graphic = line(a.x, a.y, b.x, b.y)
    }
    return <g key={item.id} className="drawing-object" stroke={item.color} opacity={item.opacity ?? 1} strokeDasharray={item.dash || undefined}
      style={{ strokeWidth: item.stroke ?? 2 }} onPointerDown={event => begin(event, item)}>
      {graphic}
      {item.id === selected && !item.locked && !item.points && [a, b].slice(0, item.kind === 'Text' ? 1 : 2).map((anchor, index) =>
        <circle key={index} cx={anchor.x} cy={anchor.y} r="5" fill={item.color} onPointerDown={event => begin(event, item, index ? 'b' : 'a')} />)}
    </g>
  }

  return <>
    <div className="drawing-tools">
      <select aria-label="Drawing tool" value={tool} onChange={event => setTool(event.target.value as typeof tool)}>
        <option>Pointer</option>{tools.map(item => <option key={item}>{item}</option>)}
      </select>
      <button type="button" className="quiet" aria-pressed={magnet} onClick={() => setMagnet(!magnet)}>Magnet</button>
      <button type="button" className="quiet" disabled={!history.past.length} onClick={undo}>Undo</button>
      <button type="button" className="quiet" disabled={!history.future.length} onClick={redo}>Redo</button>
      {drawings.length > 0 && <select aria-label="Select drawing" value={selected} onChange={event => setSelected(event.target.value)}>
        <option value="">Select drawing</option>{drawings.map((item, index) => <option key={item.id} value={item.id}>{item.kind} {index + 1}</option>)}
      </select>}
      {active && <>
        <input aria-label="Drawing color" type="color" disabled={active.locked} value={active.color} onChange={event => update({ color: event.target.value })} />
        {active.kind === 'Text' && <input aria-label="Annotation text" maxLength={80} disabled={active.locked} value={active.text} onChange={event => update({ text: event.target.value })} />}
        {(active.kind === 'Long position' || active.kind === 'Short position') &&
          <input aria-label="Reward-risk ratio" type="number" min="0.1" max="20" step="0.1" disabled={active.locked} value={active.ratio ?? 1}
            onChange={event => { if (event.target.validity.valid && event.target.value) update({ ratio: Number(event.target.value) }) }} />}
        {active.kind === 'Parallel channel' &&
          <input aria-label="Channel width in price" type="number" step="any" disabled={active.locked} placeholder="Width in price" value={active.channelWidth ?? ''}
            onChange={event => update({ channelWidth: event.target.value ? Number(event.target.value) : undefined })} />}
        <details className="drawing-appearance">
          <summary className="quiet">Appearance</summary>
          <div>
            <label>Width <input type="number" min="1" max="24" value={active.stroke ?? 2} disabled={active.locked}
              onChange={event => { if (event.target.validity.valid && event.target.value) update({ stroke: Number(event.target.value) }) }} /></label>
            <label>Opacity <input type="range" min=".1" max="1" step=".05" value={active.opacity ?? 1} disabled={active.locked}
              onChange={event => update({ opacity: Number(event.target.value) })} /></label>
            <label>Line <select value={active.dash ?? ''} disabled={active.locked} onChange={event => update({ dash: event.target.value })}>
              <option value="">Solid</option><option value="6 4">Dashed</option><option value="1 4">Dotted</option>
            </select></label>
            <label><input type="checkbox" checked={active.timeframe !== undefined} disabled={active.locked}
              onChange={event => update({ timeframe: event.target.checked ? timeframe : undefined })} /> This timeframe only</label>
          </div>
        </details>
        <button type="button" className="quiet" onClick={() => {
          const item = { ...active, id: crypto.randomUUID(), locked: false }
          commit([...drawings, item])
          setSelected(item.id)
        }}>Duplicate</button>
        <button type="button" className="quiet" onClick={() => update({ locked: !active.locked })}>{active.locked ? 'Unlock' : 'Lock'}</button>
        <button type="button" className="quiet" onClick={() => update({ hidden: !active.hidden })}>{active.hidden ? 'Show' : 'Hide'}</button>
        <button type="button" className="quiet" disabled={active.locked} onClick={() => { commit(drawings.filter(item => item.id !== active.id)); setSelected('') }}>Delete</button>
      </>}
    </div>
    <svg ref={canvas} className={'drawing-overlay' + (tool !== 'Pointer' || draft ? ' drawing-overlay--active' : '')}
      aria-label="Chart drawings" onPointerDown={event => begin(event)} onPointerMove={move} onPointerUp={end}
      onPointerCancel={() => { drag.current = null; latest.current = null; setDraft(null) }}>
      {drawings.filter(item => item.id !== draft?.id).map(shape)}{draft && shape(draft)}
    </svg>
  </>
}
