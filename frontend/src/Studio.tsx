import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { candleRange, datasetQuery, intervalLabel, type MarketPage } from './marketData'
import { ChevronLeft, ChevronRight, Maximize, Pause, Play, RotateCcw, Upload } from 'lucide-react'
import { aggregateCandles, parseCandles, type Candle, type Order } from './replay'
import { demoCandles, DEMO_DATASET_ID, DEMO_DATASET_NAME, DEMO_START } from './demoCandles'
import MarketChart, { formats, scaleModes, timeframes, type Display, type OrderLevel, type Style } from './MarketChart'
import { instruments, simulate, sizeLots, type Costs, type EntryType, type SimOrder, type Sizing } from './simulation'

const savedKey = 'tradelab.replay.checkpoint'
const MAX_WORKSPACE_ROWS = 12_000

export default function Studio({ light, timezone, initialDataset }: { light: boolean; timezone: string; initialDataset?: string }) {
  const [source, setSource] = useState<Candle[]>(initialDataset ? [] : demoCandles)
  const [market, setMarket] = useState<MarketPage | null>(null)
  const [marketDate, setMarketDate] = useState('')
  const [marketBusy, setMarketBusy] = useState(false)
  const [marketError, setMarketError] = useState('')
  const marketRequest = useRef<AbortController | null>(null)
  const picker = useQuery(datasetQuery)
  const [fileId, setFileId] = useState(DEMO_DATASET_ID)
  const [name, setName] = useState(DEMO_DATASET_NAME)
  const [cursor, setCursor] = useState(DEMO_START)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [chartSettings, setChartSettings] = useState(() => {
    try { return JSON.parse(localStorage.getItem('tradelab.chart.settings') || '{}') } catch { return {} }
  })
  const display: Display = useMemo(() => chartSettings.display ?? {}, [chartSettings.display])
  const updateDisplay = (next: Display) => setChartSettings((current: object) => ({ ...current, display: next }))
  const timeframe: number = chartSettings.timeframe ?? 0
  const style: Style = Object.hasOwn(formats, chartSettings.style) ? chartSettings.style : 'Candles'
  const height: number = Math.max(240, Math.min(760, Number(chartSettings.height) || 460))
  const secondary: number = chartSettings.secondary ?? 0
  const setTimeframe = (value: number) => setChartSettings((current: object) => ({ ...current, timeframe: value }))
  const setStyle = (value: Style) => setChartSettings((current: object) => ({ ...current, style: value }))
  useEffect(() => { try { localStorage.setItem('tradelab.chart.settings', JSON.stringify(chartSettings)) } catch { /* Browser storage unavailable. */ } }, [chartSettings])
  const [status, setStatus] = useState('')
  const [orders, setOrders] = useState<SimOrder[]>([])
  const [terminalTab, setTerminalTab] = useState<'all' | 'open' | 'pending' | 'closed' | 'stats'>('all')
  const [pickLevel, setPickLevel] = useState<'stop' | 'target' | 'trigger' | ''>('')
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
  const inferredInterval = useMemo(() => source.slice(1).reduce((min, bar, index) => Math.min(min, bar.time - source[index].time), Infinity), [source])
  const interval = market?.dataset.interval ?? inferredInterval
  const supported = (value: number) => value === 0 || (value < 0 ? interval <= (value === -1 ? 2678400 : value === -2 ? 7948800 : 31622400) : value >= interval && value % interval === 0)
  const primary = supported(timeframe) ? timeframe : 0
  const compare = supported(secondary) ? secondary : 0
  const bars = useMemo(() => primary ? aggregateCandles(revealed, primary) : revealed, [revealed, primary])
  const compareBars = useMemo(() => compare ? aggregateCandles(revealed, compare) : [], [revealed, compare])
  const results = useMemo(() => orders.filter(order => order.submitted <= cursor).map(order => ({ order, result: simulate(order, revealed) })), [orders, revealed, cursor])
  const cancelled = (order: SimOrder) => order.cancelledAt !== undefined && order.cancelledAt <= cursor
  const pending = results.find(({ order, result }) => !result && !cancelled(order))
  const occupied = Boolean(pending) || results.some(({ result }) => result && result.remaining > 0)
  const isDemo = fileId === DEMO_DATASET_ID
  const last = source.length - 1
  const timestamp = revealed.at(-1)
  const pnl = results.reduce((total, { result }) => total + (result?.pnl ?? 0), 0)
  const manualInstrument = instrumentIndex === 0 ? { ...instruments[0], contract: Number(contract) } : instruments[instrumentIndex]
  const instrument = market ? {
    symbol: market.dataset.symbol, contract: market.dataset.contract_size ?? 0,
    step: market.dataset.lot_step ?? 0, currency: market.dataset.quote_currency ?? 'Quote',
  } : manualInstrument
  const currentPosition = results.find(({ result }) => result && result.remaining > 0)
  const liveOrder = currentPosition ?? pending
  const levels = useMemo<OrderLevel[]>(() => liveOrder ? [
    { price: liveOrder.result?.entry ?? liveOrder.order.trigger, title: liveOrder.result ? 'Entry' : 'Queued', color: '#6e99ff' },
    { price: liveOrder.result?.stop ?? liveOrder.order.stop, title: 'SL', color: '#ee6475' },
    { price: liveOrder.order.target, title: 'TP', color: '#31b495' },
  ] : [], [liveOrder])
  const closed = results.filter(({ result }) => result?.exitIndex !== undefined)
  const metrics = useMemo(() => {
    let balance = 0, peak = 0, drawdown = 0, wins = 0, losses = 0, gain = 0, loss = 0
    for (const { result } of results) {
      if (result?.exitIndex === undefined) continue
      balance += result.pnl
      peak = Math.max(peak, balance)
      drawdown = Math.max(drawdown, peak - balance)
      if (result.pnl > 0) { wins++; gain += result.pnl }
      if (result.pnl < 0) { losses++; loss -= result.pnl }
    }
    return { wins, losses, drawdown, gain, loss, pnl: balance }
  }, [results])
  const terminalRows = results.filter(({ order, result }) => terminalTab === 'all'
    || terminalTab === 'closed' && result?.exitIndex !== undefined
    || terminalTab === 'open' && Boolean(result && result.remaining > 0)
    || terminalTab === 'pending' && !result && !cancelled(order))
  const sessionCurrency = results[0]?.order.instrument.currency
  const cash = Number(balance) + pnl
  const canContinue = Boolean(market?.has_after && source.length < MAX_WORKSPACE_ROWS)
  const atEnd = cursor >= last && !canContinue

  function useMarketPage(page: MarketPage, initialIndex?: number) {
    if (page.candles.length < 2) throw new Error('This range has fewer than two candles.')
    setMarket(page)
    setSource(page.candles)
    setFileId(page.dataset.id + ':' + page.candles[0].time)
    setName(page.dataset.symbol + ' · ' + page.dataset.provider + ' · ' + intervalLabel(page.dataset.interval))
    setCursor(initialIndex ?? Math.max(0, page.candles.length - 121))
    setOrders([])
    setPlaying(false)
  }

  useEffect(() => {
    if (!initialDataset) return
    const controller = new AbortController()
    marketRequest.current = controller
    setMarketBusy(true)
    candleRange(initialDataset, '', controller.signal).then(page => {
      if (!controller.signal.aborted) useMarketPage(page)
    }).catch(error => {
      if (!controller.signal.aborted) setMarketError(error.message)
    }).finally(() => {
      if (!controller.signal.aborted) setMarketBusy(false)
    })
    return () => marketRequest.current?.abort()
  }, [initialDataset])

  async function readMarket(direction: 'before' | 'after' | 'date') {
    if (!market || marketBusy) return
    if (direction === 'date' && !marketDate) return
    setMarketBusy(true)
    setMarketError('')
    const controller = new AbortController()
    marketRequest.current = controller
    const params = new URLSearchParams()
    const limit = Math.min(2500, MAX_WORKSPACE_ROWS - source.length)
    if (direction === 'date') {
      params.set('start', String(Date.parse(marketDate) / 1000))
      params.set('limit', '1300')
    }
    else {
      if (limit < 1) { setMarketBusy(false); return }
      params.set(direction, String(direction === 'before' ? source[0].time : source[last].time))
      params.set('limit', String(limit))
    }
    try {
      const page = await candleRange(market.dataset.id, '?' + params, controller.signal)
      if (controller.signal.aborted) return
      if (direction === 'date') {
        if (!page.candles.length) throw new Error('No candles are available at or after that date.')
        const context = await candleRange(market.dataset.id, '?before=' + page.candles[0].time + '&limit=1200', controller.signal)
        if (!controller.signal.aborted) useMarketPage({ ...page, candles: [...context.candles, ...page.candles], has_before: context.has_before }, context.candles.length)
      } else if (direction === 'after') {
        setSource(current => [...current, ...page.candles])
        setMarket({ ...market, has_after: page.has_after })
      } else {
        setSource(current => [...page.candles, ...current])
        setCursor(current => current + page.candles.length)
        setOrders(current => current.map(order => ({ ...order, submitted: order.submitted + page.candles.length,
          cancelledAt: order.cancelledAt === undefined ? undefined : order.cancelledAt + page.candles.length,
          adjustments: order.adjustments.map(change => ({ ...change, index: change.index + page.candles.length })),
        })))
        setMarket({ ...market, has_before: page.has_before })
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        setMarketError(error instanceof Error ? error.message : 'Unable to load candle range.')
        setPlaying(false)
      }
    } finally {
      if (!controller.signal.aborted) setMarketBusy(false)
    }
  }

  useEffect(() => {
    if (!playing || atEnd || marketBusy) return
    const timer = window.setTimeout(() => {
      if (cursor >= last) void readMarket('after')
      else setCursor(cursor + 1)
    }, 1000 / speed)
    return () => window.clearTimeout(timer)
  }, [playing, atEnd, cursor, speed, last, marketBusy])

  async function load(file: File) {
    setStatus('')
    try {
      if (file.size > 8 * 1024 * 1024) throw new Error('Use a CSV smaller than 8 MB.')
      const content = await file.arrayBuffer()
      const candles = parseCandles(new TextDecoder().decode(content))
      const digest = await crypto.subtle.digest('SHA-256', content)
      setFileId(Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join(''))
      marketRequest.current?.abort(); setMarket(null); setMarketBusy(false); setMarketError('')
      setSource(candles); setName(file.name); setCursor(0); setOrders([]); setPlaying(false)
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not read the CSV.')
    }
  }

  function loadDemo() {
    marketRequest.current?.abort(); setMarket(null); setMarketBusy(false); setMarketError('')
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
      localStorage.setItem(savedKey + ':' + fileId, JSON.stringify({ fileId, firstTime: source[0]?.time, cursor, timeframe, style, orders, balance, instrumentIndex, contract, costs }))
      setStatus('Session saved for this dataset in this browser.')
    } catch {
      setStatus('The replay cursor could not be saved.')
    }
  }

  function resume() {
    try {
      const saved = JSON.parse(localStorage.getItem(savedKey + ':' + fileId) ?? localStorage.getItem(savedKey) ?? 'null')
      if (saved?.fileId !== fileId || !Number.isSafeInteger(saved.cursor) || saved.firstTime !== undefined && saved.firstTime !== source[0]?.time) {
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
        !Number.isFinite(instrument.contract) || instrument.contract <= 0 || instrument.step <= 0 ||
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
      ...order, cancelledAt: order.cancelledAt !== undefined && order.cancelledAt <= cursor ? order.cancelledAt : undefined,
      adjustments: order.adjustments.filter(change => change.index <= cursor),
    })), { id: crypto.randomUUID(), direction, submitted: cursor, stop: stopPrice, target: targetPrice, type: entryType, trigger: mark, lots, instrument, costs, adjustments: [] }])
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
      ...order, cancelledAt: order.cancelledAt !== undefined && order.cancelledAt <= cursor ? order.cancelledAt : undefined,
      adjustments: [...order.adjustments.filter(change => change.index <= cursor),
        ...(order === currentPosition.order ? [{ index: cursor, type, fraction }] : [])],
    })))
  }

  function cancelPending() {
    if (!pending || pending.result) return
    setPlaying(false)
    setOrders(current => current.filter(order => order.submitted <= cursor).map(order => ({
      ...order,
      cancelledAt: order === pending.order ? cursor : order.cancelledAt !== undefined && order.cancelledAt <= cursor ? order.cancelledAt : undefined,
      adjustments: order.adjustments.filter(change => change.index <= cursor),
    })))
  }

  function pickPrice(price: number) {
    const formatted = String(Number(price.toPrecision(9)))
    if (pickLevel === 'stop') setStop(formatted)
    if (pickLevel === 'target') setTarget(formatted)
    if (pickLevel === 'trigger') setTrigger(formatted)
    setPickLevel('')
  }

  return <section className="panel studio" ref={panel}>
    <div className="studio-toolbar">
      <label className="quiet file-select"><Upload size={15} /> Import OHLC CSV <input type="file" accept=".csv,text/csv" aria-label="Import OHLC CSV" onChange={event => {
        const file = event.target.files?.[0]
        event.target.value = ''
        if (file) void load(file)
      }} /></label>
      <select aria-label="Instrument dataset" value={market?.dataset.id ?? (source.length ? '' : initialDataset || '')}
        onChange={event => { if (event.target.value) window.location.hash = 'studio/' + event.target.value; else if (initialDataset) window.location.hash = 'studio'; else loadDemo() }}>
        <option value="">Built-in demo</option>
        {initialDataset && !picker.data?.some(item => item.id === initialDataset) && <option value={initialDataset}>Selected dataset</option>}
        {picker.data?.filter(item => item.candle_count > 1 || item.id === initialDataset).map(item =>
          <option key={item.id} value={item.id}>{item.symbol} · {item.provider} · {intervalLabel(item.interval)}</option>)}
      </select>
      <a className="quiet" href="#market">Market Data</a>
      {(!isDemo || initialDataset) && <button type="button" className="quiet" onClick={loadDemo}>Load demo candles</button>}
      <span className="studio-file" aria-label="Replay dataset">{source.length ? name : 'Historical dataset'}{isDemo && source.length ? ' · 1-minute OHLC' : ''}</span>
        <select aria-label="Replay timeframe" value={primary} onChange={event => setTimeframe(Number(event.target.value))}>{timeframes.filter(([, value]) => supported(value)).map(([label, value]) => <option key={value} value={value}>{label}</option>)}</select>
        <select aria-label="Chart type" value={style} onChange={event => setStyle(event.target.value as Style)}>{Object.keys(formats).map(format => <option key={format}>{format}</option>)}</select>
        <label className="workspace-control">Compare <select aria-label="Comparison timeframe" value={compare} onChange={event => setChartSettings((current: object) => ({ ...current, secondary: Number(event.target.value) }))}>
          <option value={0}>Off</option>{timeframes.filter(([, value]) => value !== 0 && supported(value)).map(([label, value]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label className="workspace-control">Chart height <input aria-label="Chart panel height" type="range" min={240} max={760} step={20} value={height}
          onChange={event => setChartSettings((current: object) => ({ ...current, height: Number(event.target.value) }))} /></label>
        <details className="chart-settings"><summary className="quiet">Chart settings</summary><div>
          <label>Price scale <select value={display.scale ?? 'Linear'} onChange={event => updateDisplay({ ...display, scale: event.target.value as Display['scale'] })}>
            {Object.keys(scaleModes).map(mode => <option key={mode}>{mode}</option>)}
          </select></label>
          <label><input type="checkbox" checked={display.grid !== false} onChange={event => updateDisplay({ ...display, grid: event.target.checked })} /> Grid</label>
          <label><input type="checkbox" checked={display.volume !== false} onChange={event => updateDisplay({ ...display, volume: event.target.checked })} /> Volume when available</label>
          <label><input type="checkbox" checked={Boolean(display.sma)} onChange={event => updateDisplay({ ...display, sma: event.target.checked })} /> SMA</label>
          <label><input type="checkbox" checked={Boolean(display.ema)} onChange={event => updateDisplay({ ...display, ema: event.target.checked })} /> EMA</label>
          <label>Period <input type="number" min={2} max={300} value={display.period ?? 20}
            onChange={event => { const period = Number(event.target.value); if (Number.isInteger(period) && period >= 2 && period <= 300) updateDisplay({ ...display, period }) }} /></label>
        </div></details>
        <button className="icon" aria-label="Toggle fullscreen replay" onClick={() => {
          const action = document.fullscreenElement ? document.exitFullscreen() : panel.current?.requestFullscreen()
          action?.catch(() => setStatus('Fullscreen is unavailable.'))
        }}><Maximize size={16} /></button>
    </div>
    {market && <div className="studio-toolbar market-range">
      <button className="quiet" disabled={!market.has_before || marketBusy || source.length >= MAX_WORKSPACE_ROWS} onClick={() => void readMarket('before')}>Load earlier</button>
      <button className="quiet" disabled={!canContinue || marketBusy} onClick={() => void readMarket('after')}>Load later</button>
      <label className="workspace-control">UTC date <input type="date" value={marketDate} onChange={event => setMarketDate(event.target.value)} /></label>
      <button className="quiet" disabled={!marketDate || marketBusy} onClick={() => void readMarket('date')}>Start at date</button>
      <span className="studio-file">{source.length.toLocaleString()} candles loaded{source.length >= MAX_WORKSPACE_ROWS ? ' · window limit' : ''}</span>
    </div>}
    {marketBusy && <p className="section-foot" role="status">Loading historical range…</p>}
    {marketError && <p className="section-foot" role="alert">{marketError}</p>}
    {source.length > 0 && <>
      <div className="studio-toolbar chart-order-tools">
        <strong>Simulated order</strong>
        <button className="quiet" aria-pressed={direction === 'Long'} onClick={() => setDirection('Long')}>Buy</button>
        <button className="quiet" aria-pressed={direction === 'Short'} onClick={() => setDirection('Short')}>Sell</button>
        <select aria-label="Chart price selection" value={pickLevel} onChange={event => setPickLevel(event.target.value as typeof pickLevel)}>
          <option value="">Choose level from chart</option><option value="stop">Stop loss</option><option value="target">Take profit</option>
          {entryType !== 'Market' && <option value="trigger">Pending entry</option>}
        </select>
        {pickLevel && <span className="studio-file" role="status">Click a price on the chart.</span>}
      </div>
      <MarketChart bars={bars} style={style} light={light} height={height} timeframe={primary} timezone={timezone} display={display} levels={levels} onPick={pickLevel ? pickPrice : undefined}
        onEarlier={market?.has_before && !marketBusy && source.length < MAX_WORKSPACE_ROWS ? () => void readMarket('before') : undefined} revealedThrough={timestamp?.time} drawingKey={'tradelab.drawings:' + (market?.dataset.id ?? fileId)} />
      {compare !== 0 && <section aria-label="Synchronized comparison chart"><div className="studio-compare">Comparison · {timeframes.find(([, value]) => value === compare)?.[0]} · Same replay cursor</div>
        <MarketChart bars={compareBars} style={style} light={light} height={Math.max(220, height / 2)} timeframe={compare} timezone={timezone} display={display} />
      </section>}
      <div className="replay-controls">
        <button className="icon" aria-label="Reset replay" onClick={() => { move(isDemo ? DEMO_START : 0); setOrders([]) }}><RotateCcw size={16} /></button>
        <button className="icon" aria-label="Previous candle" disabled={cursor === 0} onClick={() => move(cursor - 1)}><ChevronLeft size={18} /></button>
        <button className="icon" aria-label={playing && !atEnd ? 'Pause replay' : 'Play replay'} disabled={atEnd} onClick={() => setPlaying(!playing)}>{playing && !atEnd ? <Pause size={17} /> : <Play size={17} />}</button>
        <button className="icon" aria-label="Next candle" disabled={atEnd || marketBusy} onClick={() => { if (cursor >= last) void readMarket('after'); else move(cursor + 1) }}><ChevronRight size={18} /></button>
        <select aria-label="Playback speed" value={speed} onChange={event => setSpeed(Number(event.target.value))}>{[0.5, 1, 2, 5, 10, 20, 50].map(rate => <option key={rate} value={rate}>{rate}×</option>)}</select>
        <input aria-label="Replay progress" type="range" min={0} max={last} value={cursor} onChange={event => move(Number(event.target.value))} />
        <span className="numeric replay-time" aria-live="off">{timestamp && new Date(timestamp.time * 1000).toLocaleString('en-GB', { timeZone: timezone })} · {cursor + 1}/{source.length}</span>
        <button className="quiet" onClick={save}>Save session</button><button className="quiet" onClick={resume}>Resume session</button>
      </div>
      <div className="panel-head"><div><h2>Simulated trades</h2><p>Stop first on ambiguous candles · Quote-currency settlement</p></div><span className="numeric">P&L {pnl.toFixed(2)} {sessionCurrency ?? instrument.currency}</span></div>
      <details className="studio-ticket" open>
        <summary>Order ticket</summary>
      <form className="order-ticket" onSubmit={event => { event.preventDefault(); submitOrder() }}>
        {market ? <div className="studio-file">{instrument.symbol} · {instrument.currency}{instrument.contract && instrument.step ? '' : ' · sizing metadata unavailable'}</div> : <label>Instrument<select value={instrumentIndex} onChange={event => setInstrumentIndex(Number(event.target.value))}>{instruments.map((item, index) => <option key={item.symbol} value={index}>{item.symbol}</option>)}</select></label>}
        {!market && instrumentIndex === 0 && <label>Units per lot<input type="number" min="0.000001" step="any" value={contract} onChange={event => setContract(event.target.value)} /></label>}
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
          {pending && <button type="button" className="quiet" onClick={cancelPending}>Cancel pending order</button>}
          {currentPosition && <><button type="button" className="quiet" onClick={() => adjust('breakeven')}>Move to breakeven</button>
            <button type="button" className="quiet" onClick={() => adjust('close', 0.5)}>Close half</button><button type="button" className="quiet" onClick={() => adjust('close', 1)}>Close position</button></>}
        </div>
      </form>
      </details>
      <div className="studio-toolbar terminal-tabs">
        <div className="segmented" role="group" aria-label="Trading terminal">
          {(['all', 'open', 'pending', 'closed', 'stats'] as const).map(tab => <button key={tab} aria-pressed={terminalTab === tab} onClick={() => setTerminalTab(tab)}>{{ all: 'All trades', open: 'Open', pending: 'Pending', closed: 'Closed', stats: 'Statistics' }[tab]}</button>)}
        </div>
      </div>
      {terminalTab === 'stats' ? <dl className="definitions">
        {Object.entries({
          'Closed trades': closed.length, 'Wins / losses': metrics.wins + ' / ' + metrics.losses,
          'Win rate': closed.length ? (100 * metrics.wins / closed.length).toFixed(1) + '%' : '—',
          'Net P&L': metrics.pnl.toFixed(2), 'Profit factor': metrics.loss ? (metrics.gain / metrics.loss).toFixed(2) : '—',
          'Closed balance drawdown': metrics.drawdown.toFixed(2),
        }).map(([label, value]) => <div key={label}><dt>{label}</dt><dd className="numeric">{value}</dd></div>)}
      </dl> : terminalRows.length > 0 ? <div className="table-scroll"><table><thead><tr><th>Instrument</th><th>Side</th><th>Lots</th><th>Entry</th><th>Exit</th><th>Net P&L</th><th>Realized R</th><th>Hold time</th><th>Time to SL / TP</th><th>Status</th></tr></thead><tbody>
        {terminalRows.map(({ order, result }) => {
          const end = result?.exitIndex ?? cursor
          const holding = result ? (revealed[end].time - revealed[result.entryIndex].time) / 60 : null
          const bracketExit = result?.reason?.startsWith('Stop') || result?.reason?.startsWith('Target') || result?.reason === 'Take profit'
          return <Fragment key={order.id ?? order.submitted}><tr><td>{order.instrument.symbol}</td><td>{order.direction}</td><td>{order.lots}</td><td>{result?.entry ?? '—'}</td><td>{result?.exit ?? '—'}</td>
            <td>{result?.fills.length ? result.pnl.toFixed(2) : '—'}</td><td>{result?.fills.length && result.risk > 0 ? (result.pnl / result.risk).toFixed(2) + 'R' : '—'}</td>
            <td>{holding === null ? '—' : Math.round(holding) + ' min'}</td>
            <td>{bracketExit && holding !== null ? Math.round(holding) + ' min' : '—'}</td>
            <td>{result ? result.reason ?? (result.fills.length ? 'Partially closed' : 'Open') : cancelled(order) ? 'Cancelled' : 'Queued'}{result?.ambiguous ? ' · Ambiguous candle' : ''}</td></tr>
          {result && result.fills.length > 0 && <tr><td colSpan={10} className="simulation-fills"><details><summary>Recorded exits ({result.fills.length})</summary>
            <ul>{result.fills.map((fill, index) => <li key={index}>{fill.reason} · {fill.lots} lots at {fill.price} · {fill.pnl.toFixed(2)} {order.instrument.currency}</li>)}</ul>
          </details></td></tr>}</Fragment>
        })}
      </tbody></table></div> : <p className="section-foot">No orders in this view.</p>}
    </>}
    {status && <p className="section-foot" role="status">{status}</p>}
  </section>
}
