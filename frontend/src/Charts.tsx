import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Database, Maximize, Star } from 'lucide-react'
import MarketChart, { formats, scaleModes, timeframes, type Display, type Style } from './MarketChart'
import { candleRange, datasetQuery, intervalLabel, marketFetch, type QuoteState } from './marketData'
import { aggregateCandles, type Candle } from './replay'

const PAGE_SIZE = 2500
const MAX_BARS = 12000
const WATCHLIST = 'tradelab.market.watchlist'
const RECENT = 'tradelab.charts.recent'
const SETTINGS = 'tradelab.charts.settings'

type View = { candles: Candle[]; before: boolean; after: boolean }
type Settings = { timeframe?: number; compare?: number; height?: number; style?: Style; display?: Display }

function readStorage<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback } catch { return fallback }
}
function store(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* Local storage can be unavailable. */ }
}

export default function Charts({ initialDataset, light, timezone }: { initialDataset?: string; light: boolean; timezone: string }) {
  const cache = useQueryClient()
  const datasets = useQuery(datasetQuery)
  const [identifier, setIdentifier] = useState(initialDataset ?? '')
  const [view, setView] = useState<View | null>(null)
  const [busy, setBusy] = useState(false)
  const [date, setDate] = useState('')
  const [focusTime, setFocusTime] = useState<number>()
  const [error, setError] = useState('')
  const [watchOnly, setWatchOnly] = useState(false)
  const [watchlist, setWatchlist] = useState(() => readStorage<string[]>(WATCHLIST, []))
  const [recent, setRecent] = useState(() => readStorage<string[]>(RECENT, []))
  const [settings, setSettings] = useState(() => readStorage<Settings>(SETTINGS, {}))
  const panel = useRef<HTMLElement>(null)
  const request = useRef<AbortController | null>(null)
  const activeDataset = datasets.data?.find(item => item.id === identifier)
  const quote = useQuery({
    queryKey: ['market-current', identifier],
    queryFn: ({ signal }) => marketFetch<QuoteState>('/datasets/' + encodeURIComponent(identifier) + '/current', { signal }),
    enabled: Boolean(activeDataset),
    refetchInterval: result => result.state.data?.enabled ? 5000 : false,
    retry: false,
  })
  const initial = useQuery({
    queryKey: ['chart-candles', identifier],
    queryFn: ({ signal }) => candleRange(identifier, '?limit=' + PAGE_SIZE, signal),
    enabled: Boolean(activeDataset),
    retry: false,
  })

  useEffect(() => {
    if (identifier || !datasets.data) return
    const preferred = recent.find(id => datasets.data.some(item => item.id === id && item.candle_count > 0))
    const available = datasets.data.find(item => item.candle_count > 0)
    if (preferred || available) setIdentifier(preferred ?? available!.id)
  }, [datasets.data, identifier, recent])

  useEffect(() => {
    if (!initial.data) return
    const data = initial.data
    setView({ candles: data.candles, before: data.has_before, after: data.has_after })
  }, [initial.data])

  useEffect(() => {
    if (!activeDataset) return
    const next = [activeDataset.id, ...readStorage<string[]>(RECENT, []).filter(id => id !== activeDataset.id)].slice(0, 12)
    setRecent(next)
    store(RECENT, next)
  }, [activeDataset?.id])

  useEffect(() => () => request.current?.abort(), [])

  const ordered = useMemo(() => [...(datasets.data ?? [])].filter(item => item.candle_count > 0).sort((a, b) => {
    const rank = (id: string) => { const index = recent.indexOf(id); return index < 0 ? 100 : index }
    return rank(a.id) - rank(b.id)
  }), [datasets.data, recent])

  function updateSettings(patch: Settings) {
    const next = { ...settings, ...patch }
    setSettings(next)
    store(SETTINGS, next)
  }

  function chooseDataset(id: string) {
    request.current?.abort()
    setIdentifier(id)
    setView(null)
    setBusy(false)
    setError('')
    setDate('')
    setFocusTime(undefined)
  }

  async function load(direction: 'before' | 'after' | 'date' | 'latest', quiet = false) {
    if (!identifier || busy || !view && direction !== 'latest') return
    if (direction === 'date' && !date) return
    const controller = new AbortController()
    request.current?.abort()
    request.current = controller
    setBusy(true)
    if (!quiet) setError('')
    try {
      const edge = direction === 'before' ? view?.candles[0]?.time : view?.candles.at(-1)?.time
      const boundary = direction === 'date' ? 'start=' + Date.parse(date) / 1000
        : direction === 'latest' ? '' : direction + '=' + edge
      const page = await candleRange(identifier, '?' + boundary + (boundary ? '&' : '') + 'limit=' + PAGE_SIZE, controller.signal)
      if (controller.signal.aborted) return
      if (direction === 'date' || direction === 'latest') {
        if (!page.candles.length) throw new Error('No candles are available in that part of the dataset.')
        setFocusTime(direction === 'date' ? page.candles[0].time : undefined)
        setView({ candles: page.candles, before: page.has_before, after: page.has_after })
      } else {
        setView(current => {
          if (!current) return null
          const combined = direction === 'before' ? [...page.candles, ...current.candles] : [...current.candles, ...page.candles]
          return direction === 'before'
            ? { candles: combined.slice(0, MAX_BARS), before: page.has_before, after: current.after || combined.length > MAX_BARS }
            : { candles: combined.slice(-MAX_BARS), before: current.before || combined.length > MAX_BARS, after: page.has_after }
        })
      }
    } catch (error) {
      if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Unable to load chart history.')
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  useEffect(() => {
    if (view?.candles.length && !view.after && quote.data?.enabled && quote.data.last_success) void load('after', true)
  }, [quote.data?.last_success])

  async function toggleCurrent() {
    if (!identifier) return
    setError('')
    try {
      await marketFetch('/datasets/' + encodeURIComponent(identifier) + '/current/' + (quote.data?.enabled ? 'disable' : 'enable'), { method: 'POST' })
      await cache.invalidateQueries({ queryKey: ['market-current', identifier] })
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not change synchronization.')
    }
  }

  const base = activeDataset?.interval ?? 60
  const valid = (value: number) => value === 0 || (value < 0 ? base <= 86400 : value >= base && value % base === 0)
  const timeframe = valid(settings.timeframe ?? 0) ? settings.timeframe ?? 0 : 0
  const comparison = valid(settings.compare ?? 0) ? settings.compare ?? 0 : 0
  const style = settings.style && Object.hasOwn(formats, settings.style) ? settings.style : 'Candles'
  const height = Math.max(260, Math.min(780, settings.height ?? 520))
  const display = useMemo(() => settings.display ?? {}, [settings.display])
  const candles = useMemo(() => {
    const stored = view?.candles ?? []
    const forming = quote.data?.forming
    return forming && stored.length > 0 && !view?.after && forming.time > stored.at(-1)!.time ? [...stored, forming] : stored
  }, [view, quote.data?.forming])
  const bars = useMemo(() => timeframe ? aggregateCandles(candles, timeframe) : candles, [candles, timeframe])
  const second = useMemo(() => comparison ? aggregateCandles(candles, comparison) : [], [candles, comparison])
  const chartKey = 'tradelab.drawings:' + identifier
  const currentState = quote.data
  const stamp = (time?: number | null) => time ? new Date(time * 1000).toLocaleString('en-GB', { timeZone: timezone }) : '—'

  return <section ref={panel} className="panel studio chart-workspace">
    <div className="studio-toolbar">
      <select aria-label="Chart instrument" value={identifier} onChange={event => chooseDataset(event.target.value)}>
        <option value="" disabled>Choose instrument</option>
        {ordered.filter(item => !watchOnly || watchlist.includes(item.id) || item.id === identifier).map(item =>
          <option key={item.id} value={item.id}>{item.symbol} · {item.provider} · {intervalLabel(item.interval)}</option>)}
      </select>
      {identifier && <button className="icon" aria-label="Favorite chart instrument" aria-pressed={watchlist.includes(identifier)} onClick={() => {
        const next = watchlist.includes(identifier) ? watchlist.filter(item => item !== identifier) : [...watchlist, identifier]
        setWatchlist(next)
        store(WATCHLIST, next)
      }}><Star size={15} fill={watchlist.includes(identifier) ? 'currentColor' : 'none'} /></button>}
      <button className="quiet" aria-pressed={watchOnly} onClick={() => setWatchOnly(!watchOnly)}>Watchlist</button>
      <a className="quiet" href="#market"><Database size={14} /> Market Data</a>
      {activeDataset && <a className="quiet" href={'#studio/' + activeDataset.id}>Backtest <ArrowRight size={14} /></a>}
    </div>
    {activeDataset && <>
      <div className="chart-feed">
        <div><strong>{activeDataset.symbol}</strong><span>{activeDataset.provider} · {activeDataset.asset_class}</span></div>
        <div><span>{currentState?.status === 'polled' ? 'Last price · polled' : 'Last known price'}</span>
          <strong className="numeric">{currentState?.price == null ? view?.candles.at(-1)?.close ?? '—' : currentState.price}</strong></div>
        <div><span>{({ polled: 'Fresh snapshot', stale: 'Stale', disconnected: 'Disconnected', connecting: 'Connecting', historical: 'History only' } as const)[currentState?.status ?? 'historical']}</span>
          <strong>{currentState?.session ?? 'Unknown'}</strong></div>
        <div><span>Last successful sync</span><strong>{stamp(currentState?.last_success)}</strong></div>
        <div><span>Stored UTC range</span><strong>{activeDataset.earliest ? new Date(activeDataset.earliest * 1000).toISOString().slice(0, 10) : '—'} – {activeDataset.latest ? new Date(activeDataset.latest * 1000).toISOString().slice(0, 10) : '—'}</strong></div>
        {currentState?.supported && <button className="quiet" onClick={toggleCurrent}>{currentState.enabled ? 'Stop sync' : 'Start current sync'}</button>}
      </div>
      <div className="studio-toolbar market-range">
        <select aria-label="Chart timeframe" value={timeframe} onChange={event => updateSettings({ timeframe: Number(event.target.value) })}>
          {timeframes.filter(([, value]) => valid(value)).map(([label, value]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <select aria-label="Display type" value={style} onChange={event => updateSettings({ style: event.target.value as Style })}>
          {Object.keys(formats).map(item => <option key={item}>{item}</option>)}
        </select>
        <label className="workspace-control">Compare <select value={comparison} onChange={event => updateSettings({ compare: Number(event.target.value) })}>
          <option value={0}>Off</option>{timeframes.filter(([, value]) => value && valid(value)).map(([label, value]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label className="workspace-control">Height <input aria-label="Chart height" type="range" min={260} max={780} step={20} value={height} onChange={event => updateSettings({ height: Number(event.target.value) })} /></label>
        <details className="chart-settings"><summary className="quiet">Appearance</summary><div>
          <label>Scale <select value={display.scale ?? 'Linear'} onChange={event => updateSettings({ display: { ...display, scale: event.target.value as Display['scale'] } })}>
            {Object.keys(scaleModes).map(mode => <option key={mode}>{mode}</option>)}
          </select></label>
          <label>Up <input type="color" value={display.upColor ?? '#30c6a3'} onChange={event => updateSettings({ display: { ...display, upColor: event.target.value } })} /></label>
          <label>Down <input type="color" value={display.downColor ?? '#f06b79'} onChange={event => updateSettings({ display: { ...display, downColor: event.target.value } })} /></label>
          {(['sma', 'ema', 'grid', 'volume'] as const).map(option => <label key={option}><input type="checkbox"
            checked={display[option] ?? (option === 'grid' || option === 'volume')}
            onChange={event => updateSettings({ display: { ...display, [option]: event.target.checked } })} />{option.toUpperCase()}</label>)}
        </div></details>
        <button className="icon" aria-label="Fullscreen chart" onClick={() => {
          const action = document.fullscreenElement ? document.exitFullscreen() : panel.current?.requestFullscreen()
          action?.catch(() => setError('Fullscreen is unavailable.'))
        }}><Maximize size={16} /></button>
      </div>
    </>}
    {(error || initial.isError || currentState?.error) && <p className="section-foot" role="alert">{error || initial.error?.message || currentState?.error}</p>}
    {datasets.isPending || initial.isFetching && !view ? <p className="empty" role="status">Loading historical candles…</p>
      : datasets.isError ? <p className="empty" role="alert">{datasets.error.message} <button className="quiet" onClick={() => datasets.refetch()}>Retry</button></p>
      : !bars.length ? <p className="empty">No observations loaded. Select a downloaded instrument or <a href="#market">import historical data</a>.</p>
      : <>
        <MarketChart bars={bars} display={display} style={style} light={light} drawingKey={chartKey} height={height} timeframe={timeframe} timezone={timezone} focusTime={focusTime}
          onEarlier={view?.before && !busy ? () => void load('before') : undefined} />
        {comparison !== 0 && <section aria-label="Chart comparison"><div className="studio-compare">Comparison · {timeframes.find(([, value]) => value === comparison)?.[0]}</div>
          <MarketChart bars={second} display={display} style={style} light={light} height={Math.max(240, height / 2)} timeframe={comparison} timezone={timezone} focusTime={focusTime} />
        </section>}
        <div className="studio-toolbar market-range">
          <button className="quiet" disabled={busy || !view?.before} onClick={() => void load('before')}>Earlier</button>
          <button className="quiet" disabled={busy || !view?.after} onClick={() => void load('after')}>Later</button>
          <button className="quiet" disabled={busy} onClick={() => void load('latest')}>Latest</button>
          <label className="workspace-control">UTC date <input type="date" value={date} onChange={event => setDate(event.target.value)} /></label>
          <button className="quiet" disabled={busy || !date} onClick={() => void load('date')}>Go to date</button>
          <span className="studio-file">{busy ? 'Loading range…' : (view?.candles.length ?? 0).toLocaleString() + ' stored candles loaded'}{currentState?.forming && !view?.after ? ' · forming candle' : ''}</span>
        </div>
      </>}
  </section>
}
