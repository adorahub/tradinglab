import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { BarSeries, CandlestickSeries, ColorType, CrosshairMode, LineStyle, LineSeries, TickMarkType, createChart, type Logical, type SeriesType, type Time, type UTCTimestamp } from 'lightweight-charts'
import { ChevronLeft, ChevronRight, Maximize, Pause, Play, RotateCcw, Upload } from 'lucide-react'
import { aggregateCandles, parseCandles, type Candle, type Order } from './replay'
import Drawings, { type Projection } from './Drawings'
import { demoCandles, DEMO_DATASET_ID, DEMO_DATASET_NAME, DEMO_START } from './demoCandles'
import { instruments, simulate, sizeLots, type Costs, type EntryType, type SimOrder, type Sizing } from './simulation'

type Style = 'Candles' | 'OHLC' | 'Line'
const formats = { Candles: CandlestickSeries, OHLC: BarSeries, Line: LineSeries }
const timeframes = [['Source', 0], ['1m', 60], ['3m', 180], ['5m', 300], ['15m', 900], ['30m', 1800], ['1h', 3600], ['2h', 7200], ['4h', 14400], ['8h', 28800], ['12h', 43200], ['1D', 86400], ['1W', 604800], ['1M', -1]] as const
const savedKey = 'tradelab.replay.checkpoint'

function ReplayChart({ bars, style, light, drawingKey, height, revealedThrough, timeframe, timezone }: { bars: Candle[]; style: Style; light: boolean; drawingKey?: string; height: number; revealedThrough?: number; timeframe: number; timezone: string }) {
  const container = useRef<HTMLDivElement>(null)
  const dataRef = useRef(bars)
  const throughRef = useRef(revealedThrough)
  const [projection, setProjection] = useState<Projection | null>(null)
  const chartRef = useRef<ReturnType<typeof createChart> | null>(null)
  const updateData = useRef<((data: Candle[], identity: string) => void) | null>(null)
  const [hovered, setHovered] = useState<Candle | null>(null)
  const seriesIdentity = (drawingKey ?? 'comparison') + ':' + timeframe
  useEffect(() => {
    if (!container.current) return
    const grid = light ? '#edf0f5' : '#222a38'
    const axis = light ? '#dce3ec' : '#2e384a'
    const up = light ? '#087f68' : '#30c6a3'
    const down = light ? '#cc4150' : '#f06b79'
    const formatTime = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit' })
    const formatDate = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, day: 'numeric', month: 'short' })
    const formatStamp = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, dateStyle: 'medium', timeStyle: 'short' })
    const chart = createChart(container.current, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: light ? '#ffffff' : '#11151e' }, textColor: light ? '#46546b' : '#a0aabe', fontSize: 12 },
      grid: { vertLines: { color: grid }, horzLines: { color: grid } },
      rightPriceScale: { borderColor: axis, scaleMargins: { top: 0.16, bottom: 0.12 }, minimumWidth: 65 },
      localization: { timeFormatter: (time: Time) => typeof time === 'number' ? formatStamp.format(time * 1000) : '' },
      timeScale: {
        timeVisible: true, secondsVisible: false, rightOffset: 4, barSpacing: 9, minBarSpacing: 3, borderColor: axis, fixLeftEdge: true,
        tickMarkFormatter: (time: Time, type: TickMarkType) => typeof time === 'number'
          ? (type >= TickMarkType.Time ? formatTime : formatDate).format(time * 1000)
          : null,
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: '#7d8da3', style: LineStyle.LargeDashed, labelBackgroundColor: '#354359' },
        horzLine: { color: '#7d8da3', style: LineStyle.LargeDashed, labelBackgroundColor: '#354359' },
      },
      handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
      handleScale: { mouseWheel: true, pinch: true, axisPressedMouseMove: true },
    })
    chartRef.current = chart
    const series = chart.addSeries<SeriesType>(formats[style], {
      upColor: up, downColor: down, borderVisible: false,
      wickUpColor: up, wickDownColor: down, color: '#527bff',
      priceLineStyle: LineStyle.Dotted,
    })
    const scale = chart.timeScale()
    let previousIdentity = ''
    let previousTime: number | undefined
    let precision = 2
    updateData.current = (data, identity) => {
      const firstTime = data[0]?.time
      const reset = previousTime !== firstTime || previousIdentity !== identity
      if (reset) {
        previousTime = firstTime
        previousIdentity = identity
        precision = Math.max(2, ...data.slice(0, 120).flatMap(bar => [bar.open, bar.high, bar.low, bar.close]
          .map(price => Math.min(8, String(price).split('.')[1]?.length ?? 0))))
        series.applyOptions({ priceFormat: { type: 'price', precision, minMove: 10 ** -precision } })
      }
      series.setData(data.map(bar => ({ ...bar, value: bar.close, time: bar.time as UTCTimestamp })))
      if (reset && data.length) {
        const width = container.current?.clientWidth ?? 670
        const visible = Math.max(18, Math.floor(width / (width < 500 ? 8 : 10)))
        scale.setVisibleLogicalRange({ from: Math.max(0, data.length - visible), to: data.length + 4 })
      }
    }
    chart.subscribeCrosshairMove(event => {
      const candle = event.seriesData.get(series)
      if (candle && 'open' in candle) setHovered({ ...candle, time: Number(candle.time) })
      else if (typeof event.time === 'number') setHovered(dataRef.current.find(item => item.time === event.time) ?? null)
      else setHovered(null)
    })
    const view: Projection = {
      toScreen(point) {
        const data = dataRef.current
        if (!data.length || point.time > (throughRef.current ?? data.at(-1)!.time)) return null
        let low = 0, high = data.length - 1
        while (low < high) {
          const middle = (low + high) >>> 1
          if (data[middle].time < point.time) low = middle + 1
          else high = middle
        }
        const before = data[low - 1]
        const logical = point.time >= data[low].time ? low : before ? low - 1 + (point.time - before.time) / (data[low].time - before.time) : 0
        const x = scale.logicalToCoordinate(logical as Logical), y = series.priceToCoordinate(point.price)
        return x === null || y === null ? null : { x, y }
      },
      fromScreen(x, y, magnet) {
        const logical = scale.coordinateToLogical(x)
        const data = dataRef.current
        if (logical === null || !data.length) return null
        const index = Math.max(0, Math.min(data.length - 1, Math.round(logical)))
        const item = data[index]
        const price = series.coordinateToPrice(y)
        if (price === null) return null
        const prices = [item.open, item.high, item.low, item.close]
        const next = data[Math.min(data.length - 1, index + 1)]
        const prev = data[Math.max(0, index - 1)]
        const interval = logical >= index ? next.time - item.time : item.time - prev.time
        return {
          time: magnet ? item.time : item.time + interval * Math.max(-0.5, Math.min(0.5, logical - index)),
          price: magnet ? prices.reduce((a, b) => Math.abs(a - price) < Math.abs(b - price) ? a : b) : price,
        }
      },
    }
    let frame = 0
    const refresh = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => setProjection({ ...view }))
    }
    const element = container.current
    const observer = new ResizeObserver(refresh)
    observer.observe(element)
    scale.subscribeVisibleLogicalRangeChange(refresh)
    element.addEventListener('pointermove', refresh)
    element.addEventListener('wheel', refresh)
    refresh()
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
      scale.unsubscribeVisibleLogicalRangeChange(refresh)
      element.removeEventListener('pointermove', refresh)
      element.removeEventListener('wheel', refresh)
      updateData.current = null; chartRef.current = null; chart.remove()
    }
  }, [style, light, timezone])
  useEffect(() => { dataRef.current = bars; throughRef.current = revealedThrough; updateData.current?.(bars, seriesIdentity); setHovered(null) }, [bars, style, light, timezone, revealedThrough, seriesIdentity])
  const activeBar = hovered ?? bars.at(-1)
  const formatPrice = (value: number) => value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 8 })
  return <div className="replay-chart" style={{ height }}>
    <div className="replay-chart__readout" aria-label="Chart candle prices">
      {activeBar && <><span className={activeBar.close >= activeBar.open ? 'positive' : 'negative'}>
        {activeBar.close >= activeBar.open ? '+' : ''}{formatPrice(activeBar.close - activeBar.open)}
      </span>{(['open', 'high', 'low', 'close'] as const).map(field =>
        <span key={field}><abbr title={field}>{field[0].toUpperCase()}</abbr> {formatPrice(activeBar[field])}</span>
      )}</>}
    </div>
    <div ref={container} className="chart-canvas" />
    {drawingKey && <Drawings key={drawingKey} projection={projection} storageKey={drawingKey} />}
    <button className="quiet chart-reset" onClick={() => chartRef.current?.timeScale().fitContent()}>Fit chart</button></div>
}

export default function Studio({ light, timezone }: { light: boolean; timezone: string }) {
  const [source, setSource] = useState<Candle[]>(demoCandles)
  const [fileId, setFileId] = useState(DEMO_DATASET_ID)
  const [name, setName] = useState(DEMO_DATASET_NAME)
  const [cursor, setCursor] = useState(DEMO_START)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [chartSettings, setChartSettings] = useState(() => {
    try { return JSON.parse(localStorage.getItem('tradelab.chart.settings') || '{}') } catch { return {} }
  })
  const timeframe: number = chartSettings.timeframe ?? 0
  const style: Style = Object.hasOwn(formats, chartSettings.style) ? chartSettings.style : 'Candles'
  const height: number = Math.max(240, Math.min(760, Number(chartSettings.height) || 460))
  const secondary: number = chartSettings.secondary ?? 0
  const setTimeframe = (value: number) => setChartSettings((current: object) => ({ ...current, timeframe: value }))
  const setStyle = (value: Style) => setChartSettings((current: object) => ({ ...current, style: value }))
  useEffect(() => { try { localStorage.setItem('tradelab.chart.settings', JSON.stringify(chartSettings)) } catch { /* Browser storage unavailable. */ } }, [chartSettings])
  const [status, setStatus] = useState('')
  const [orders, setOrders] = useState<SimOrder[]>([])
  const [entryType, setEntryType] = useState<EntryType>('Market')
  const [trigger, setTrigger] = useState('')
  const [sizing, setSizing] = useState<Sizing>('Lots')
  const [amount, setAmount] = useState('1')
  const [balance, setBalance] = useState('10000')
  const [instrumentIndex, setInstrumentIndex] = useState(0)
  const [contract, setContract] = useState('1')
  const [costs, setCosts] = useState<Costs>({ spread: 0, commission: 0, slippage: 0 })
  const [stop, setStop] = useState('')
  const [target, setTarget] = useState('')
  const [direction, setDirection] = useState<Order['direction']>('Long')
  const panel = useRef<HTMLElement>(null)
  const revealed = useMemo(() => source.slice(0, cursor + 1), [source, cursor])
  const interval = useMemo(() => source.slice(1).reduce((min, bar, index) => Math.min(min, bar.time - source[index].time), Infinity), [source])
  const supported = (value: number) => value === 0 || (value === -1 ? interval <= 2678400 : value >= interval)
  const primary = supported(timeframe) ? timeframe : 0
  const compare = supported(secondary) ? secondary : 0
  const bars = useMemo(() => primary ? aggregateCandles(revealed, primary) : revealed, [revealed, primary])
  const compareBars = useMemo(() => compare ? aggregateCandles(revealed, compare) : [], [revealed, compare])
  const results = useMemo(() => orders.filter(order => order.submitted <= cursor).map(order => ({ order, result: simulate(order, revealed) })), [orders, revealed, cursor])
  const occupied = results.some(({ result }) => result === null || result.remaining > 0)
  const isDemo = fileId === DEMO_DATASET_ID
  const last = source.length - 1
  const timestamp = revealed.at(-1)
  const pnl = results.reduce((total, { result }) => total + (result?.pnl ?? 0), 0)
  const instrument = instrumentIndex === 0 ? { ...instruments[0], contract: Number(contract) } : instruments[instrumentIndex]
  const currentPosition = results.find(({ result }) => result && result.remaining > 0)
  const sessionCurrency = results[0]?.order.instrument.currency
  const cash = Number(balance) + pnl
  const atEnd = cursor >= last

  useEffect(() => {
    if (!playing || atEnd) return
    const timer = window.setTimeout(() => setCursor(cursor + 1), 1000 / speed)
    return () => window.clearTimeout(timer)
  }, [playing, atEnd, cursor, speed])

  async function load(file: File) {
    setStatus('')
    try {
      if (file.size > 8 * 1024 * 1024) throw new Error('Use a CSV smaller than 8 MB.')
      const content = await file.arrayBuffer()
      const candles = parseCandles(new TextDecoder().decode(content))
      const digest = await crypto.subtle.digest('SHA-256', content)
      setFileId(Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join(''))
      setSource(candles); setName(file.name); setCursor(0); setOrders([]); setPlaying(false)
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not read the CSV.')
    }
  }

  function loadDemo() {
    setSource(demoCandles)
    setName(DEMO_DATASET_NAME)
    setFileId(DEMO_DATASET_ID)
    setCursor(DEMO_START)
    setOrders([])
    setPlaying(false)
    setStatus('')
  }

  function move(next: number) {
    setPlaying(false)
    setCursor(Math.max(0, Math.min(last, next)))
  }

  function save() {
    try {
      localStorage.setItem(savedKey + ':' + fileId, JSON.stringify({ fileId, cursor, timeframe, style, orders, balance, instrumentIndex, contract, costs }))
      setStatus('Session saved for this dataset in this browser.')
    } catch {
      setStatus('The replay cursor could not be saved.')
    }
  }

  function resume() {
    try {
      const saved = JSON.parse(localStorage.getItem(savedKey + ':' + fileId) ?? localStorage.getItem(savedKey) ?? 'null')
      if (saved?.fileId !== fileId || !Number.isSafeInteger(saved.cursor)) {
        setStatus('No saved session for this dataset.')
        return
      }
      move(saved.cursor)
      setTimeframe(timeframes.some(([, value]) => value === saved.timeframe) ? saved.timeframe : 0)
      setStyle(Object.hasOwn(formats, saved.style) ? saved.style : 'Candles')
      if (Array.isArray(saved.orders)) setOrders(saved.orders)
      if (typeof saved.balance === 'string') setBalance(saved.balance)
      if (instruments[saved.instrumentIndex]) setInstrumentIndex(saved.instrumentIndex)
      if (typeof saved.contract === 'string') setContract(saved.contract)
      if (saved.costs) setCosts(saved.costs)
      setStatus('Replay session restored.')
    } catch {
      setStatus('The saved cursor could not be read.')
    }
  }

  function submitOrder() {
    const mark = entryType === 'Market' ? timestamp?.close : Number(trigger)
    const stopPrice = Number(stop)
    const targetPrice = Number(target)
    const valid = mark !== undefined && Number.isFinite(mark) && (direction === 'Long' ? stopPrice < mark && mark < targetPrice : targetPrice < mark && mark < stopPrice)
    if (!stop || !target || (entryType !== 'Market' && !trigger) || !Number.isFinite(stopPrice) || !Number.isFinite(targetPrice) || !valid) {
      setStatus('Set a stop and target on opposite sides of the entry reference.')
      return
    }
    if (entryType !== 'Market' && timestamp) {
      const directionFactor = direction === 'Long' ? 1 : -1
      const quote = timestamp.close + directionFactor * costs.spread / 2
      const distance = directionFactor * (mark - quote)
      if ((entryType === 'Limit' && distance > 0) || (entryType === 'Stop' && distance < 0)) {
        setStatus('Put a limit on the favorable side of the current quote or a stop on the adverse side.')
        return
      }
    }
    if ((sessionCurrency && instrument.currency !== sessionCurrency) || !Number.isFinite(cash) || cash <= 0 ||
        !Number.isFinite(instrument.contract) || instrument.contract <= 0 ||
        Object.values(costs).some(value => !Number.isFinite(value) || value < 0)) {
      setStatus('Use positive contract and account values and nonnegative costs. A session settles in one quote currency.')
      return
    }
    const lots = sizeLots(sizing, Number(amount), cash, mark, stopPrice, instrument, costs)
    if (!lots || (sizing === 'Percent' && Number(amount) > 100)) {
      setStatus('Risk or lot size is outside the instrument limits.')
      return
    }
    setPlaying(false)
    setStatus('')
    setOrders(current => [...current.filter(order => order.submitted <= cursor).map(order => ({
      ...order, adjustments: order.adjustments.filter(change => change.index <= cursor),
    })), { direction, submitted: cursor, stop: stopPrice, target: targetPrice, type: entryType, trigger: mark, lots, instrument, costs, adjustments: [] }])
  }

  function adjust(type: 'breakeven' | 'close', fraction?: number) {
    if (!currentPosition) return
    if (fraction === 0.5 && currentPosition.result!.remaining < currentPosition.order.instrument.step * 2) {
      setStatus('The remaining position is too small to close half at the lot step.')
      return
    }
    setPlaying(false)
    setStatus('')
    setOrders(current => current.filter(order => order.submitted <= cursor).map(order => ({
      ...order, adjustments: [...order.adjustments.filter(change => change.index <= cursor),
        ...(order === currentPosition.order ? [{ index: cursor, type, fraction }] : [])],
    })))
  }

  return <section className="panel studio" ref={panel}>
    <div className="studio-toolbar">
      <label className="quiet file-select"><Upload size={15} /> Import OHLC CSV <input type="file" accept=".csv,text/csv" aria-label="Import OHLC CSV" onChange={event => {
        const file = event.target.files?.[0]
        event.target.value = ''
        if (file) void load(file)
      }} /></label>
      {!isDemo && <button type="button" className="quiet" onClick={loadDemo}>Load demo candles</button>}
      <span className="studio-file" aria-label="Replay dataset">{name}{isDemo ? ' · 1-minute OHLC' : ''}</span>
        <select aria-label="Replay timeframe" value={primary} onChange={event => setTimeframe(Number(event.target.value))}>{timeframes.filter(([, value]) => supported(value)).map(([label, value]) => <option key={value} value={value}>{label}</option>)}</select>
        <select aria-label="Chart type" value={style} onChange={event => setStyle(event.target.value as Style)}>{Object.keys(formats).map(format => <option key={format}>{format}</option>)}</select>
        <label className="workspace-control">Compare <select aria-label="Comparison timeframe" value={compare} onChange={event => setChartSettings((current: object) => ({ ...current, secondary: Number(event.target.value) }))}>
          <option value={0}>Off</option>{timeframes.filter(([, value]) => value !== 0 && supported(value)).map(([label, value]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label className="workspace-control">Chart height <input aria-label="Chart panel height" type="range" min={240} max={760} step={20} value={height}
          onChange={event => setChartSettings((current: object) => ({ ...current, height: Number(event.target.value) }))} /></label>
        <button className="icon" aria-label="Toggle fullscreen replay" onClick={() => {
          const action = document.fullscreenElement ? document.exitFullscreen() : panel.current?.requestFullscreen()
          action?.catch(() => setStatus('Fullscreen is unavailable.'))
        }}><Maximize size={16} /></button>
    </div>
    <>
      <ReplayChart bars={bars} style={style} light={light} height={height} timeframe={primary} timezone={timezone} revealedThrough={timestamp?.time} drawingKey={'tradelab.drawings:' + fileId} />
      {compare !== 0 && <section aria-label="Synchronized comparison chart"><div className="studio-compare">Comparison · {timeframes.find(([, value]) => value === compare)?.[0]} · Same replay cursor</div>
        <ReplayChart bars={compareBars} style={style} light={light} height={Math.max(220, height / 2)} timeframe={compare} timezone={timezone} />
      </section>}
      <div className="replay-controls">
        <button className="icon" aria-label="Reset replay" onClick={() => { move(isDemo ? DEMO_START : 0); setOrders([]) }}><RotateCcw size={16} /></button>
        <button className="icon" aria-label="Previous candle" disabled={cursor === 0} onClick={() => move(cursor - 1)}><ChevronLeft size={18} /></button>
        <button className="icon" aria-label={playing && !atEnd ? 'Pause replay' : 'Play replay'} disabled={atEnd} onClick={() => setPlaying(!playing)}>{playing && !atEnd ? <Pause size={17} /> : <Play size={17} />}</button>
        <button className="icon" aria-label="Next candle" disabled={atEnd} onClick={() => move(cursor + 1)}><ChevronRight size={18} /></button>
        <select aria-label="Playback speed" value={speed} onChange={event => setSpeed(Number(event.target.value))}>{[0.5, 1, 2, 5, 10].map(rate => <option key={rate} value={rate}>{rate}×</option>)}</select>
        <input aria-label="Replay progress" type="range" min={0} max={last} value={cursor} onChange={event => move(Number(event.target.value))} />
        <span className="numeric replay-time" aria-live="off">{timestamp && new Date(timestamp.time * 1000).toLocaleString('en-GB', { timeZone: timezone })} · {cursor + 1}/{source.length}</span>
        <button className="quiet" onClick={save}>Save session</button><button className="quiet" onClick={resume}>Resume session</button>
      </div>
      <div className="panel-head"><div><h2>Simulated trades</h2><p>Stop first on ambiguous candles · Quote-currency settlement</p></div><span className="numeric">P&L {pnl.toFixed(2)} {sessionCurrency ?? instrument.currency}</span></div>
      <details className="studio-ticket" open>
        <summary>Order ticket</summary>
      <form className="order-ticket" onSubmit={event => { event.preventDefault(); submitOrder() }}>
        <label>Instrument<select value={instrumentIndex} onChange={event => setInstrumentIndex(Number(event.target.value))}>{instruments.map((item, index) => <option key={item.symbol} value={index}>{item.symbol}</option>)}</select></label>
        {instrumentIndex === 0 && <label>Units per lot<input type="number" min="0.000001" step="any" value={contract} onChange={event => setContract(event.target.value)} /></label>}
        <label>Starting balance<input type="number" min="0.01" step="any" value={balance} disabled={orders.length > 0} onChange={event => setBalance(event.target.value)} /></label>
        <label>Direction<select aria-label="Simulated direction" value={direction} onChange={event => setDirection(event.target.value as Order['direction'])}><option>Long</option><option>Short</option></select></label>
        <label>Order type<select value={entryType} onChange={event => setEntryType(event.target.value as EntryType)}><option>Market</option><option>Limit</option><option>Stop</option></select></label>
        {entryType !== 'Market' && <label>Trigger price<input type="number" step="any" required value={trigger} onChange={event => setTrigger(event.target.value)} /></label>}
        <label>Sizing<select value={sizing} onChange={event => setSizing(event.target.value as Sizing)}><option>Lots</option><option value="Money">Fixed risk</option><option value="Percent">% of equity</option></select></label>
        <label>{sizing === 'Lots' ? 'Lots' : sizing === 'Money' ? 'Risk amount' : 'Risk %'}<input type="number" step="any" min="0.000001" required value={amount} onChange={event => setAmount(event.target.value)} /></label>
        <label>Stop price<input type="number" step="any" required value={stop} onChange={event => setStop(event.target.value)} /></label>
        <label>Target price<input type="number" step="any" required value={target} onChange={event => setTarget(event.target.value)} /></label>
        {(['spread', 'commission', 'slippage'] as const).map(field => <label key={field}>{field === 'commission' ? 'Commission / lot / side' : field === 'spread' ? 'Spread (price)' : 'Slippage (price)'}
          <input type="number" min="0" step="any" value={costs[field]} onChange={event => setCosts({ ...costs, [field]: Number(event.target.value) })} /></label>)}
        <div className="order-ticket__actions"><button className="quiet" disabled={occupied || atEnd}>{entryType === 'Market' ? 'Queue next-open entry' : 'Queue pending order'}</button>
          {currentPosition && <><button type="button" className="quiet" onClick={() => adjust('breakeven')}>Move to breakeven</button>
            <button type="button" className="quiet" onClick={() => adjust('close', 0.5)}>Close half</button><button type="button" className="quiet" onClick={() => adjust('close', 1)}>Close position</button></>}
        </div>
      </form>
      </details>
      {results.length > 0 && <div className="table-scroll"><table><thead><tr><th>Instrument</th><th>Side</th><th>Lots</th><th>Entry</th><th>Exit</th><th>Net P&L</th><th>Realized R</th><th>Hold time</th><th>Time to SL / TP</th><th>Status</th></tr></thead><tbody>
        {results.map(({ order, result }) => {
          const end = result?.exitIndex ?? cursor
          const holding = result ? (revealed[end].time - revealed[result.entryIndex].time) / 60 : null
          const bracketExit = result?.reason?.startsWith('Stop') || result?.reason?.startsWith('Target') || result?.reason === 'Take profit'
          return <Fragment key={order.submitted}><tr><td>{order.instrument.symbol}</td><td>{order.direction}</td><td>{order.lots}</td><td>{result?.entry ?? '—'}</td><td>{result?.exit ?? '—'}</td>
            <td>{result?.fills.length ? result.pnl.toFixed(2) : '—'}</td><td>{result?.fills.length && result.risk > 0 ? (result.pnl / result.risk).toFixed(2) + 'R' : '—'}</td>
            <td>{holding === null ? '—' : Math.round(holding) + ' min'}</td>
            <td>{bracketExit && holding !== null ? Math.round(holding) + ' min' : '—'}</td>
            <td>{result ? result.reason ?? (result.fills.length ? 'Partially closed' : 'Open') : 'Queued'}{result?.ambiguous ? ' · Ambiguous candle' : ''}</td></tr>
          {result && result.fills.length > 0 && <tr><td colSpan={10} className="simulation-fills"><details><summary>Recorded exits ({result.fills.length})</summary>
            <ul>{result.fills.map((fill, index) => <li key={index}>{fill.reason} · {fill.lots} lots at {fill.price} · {fill.pnl.toFixed(2)} {order.instrument.currency}</li>)}</ul>
          </details></td></tr>}</Fragment>
        })}
      </tbody></table></div>}
    </>
    {status && <p className="section-foot" role="status">{status}</p>}
  </section>
}
