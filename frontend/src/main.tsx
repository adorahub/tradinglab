import { motion, MotionConfig } from 'motion/react'
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import {
  Activity, ArrowDownRight, ArrowLeft, ArrowRight, ArrowUpRight, BarChart3, CalendarDays,
  ChartCandlestick, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, Command, Database, Download, FlaskConical,
  LayoutDashboard, ListChecks, Moon, NotebookPen, PanelLeftClose, PanelLeftOpen, Radio, Search,
  Settings2, Sun, Wallet, X,
} from 'lucide-react'
import Chart from './Chart'
import TradeCarousel from './TradeCarousel'
import CalendarGlassCards from './CalendarGlassCards'
import { breakdown, money, net, summarize, type Trade, type Workspace } from './model'
import './styles.css'
import { AuthPage, Landing, MissingPage } from './PublicSite'
import LandingPage from './landingpage/LandingPage'
import PaletteToggle from './PaletteToggle'

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(error => console.error('Offline shell unavailable', error))
}

const Charts = lazy(() => import('./Charts'))
const Studio = lazy(() => import('./Studio'))
const Accounts = lazy(() => import('./Accounts'))
const MT5Journal = lazy(() => import('./MT5Journal'))
const MarketDataCenter = lazy(() => import('./MarketDataCenter'))

const pages = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'live', label: 'Live Trades', icon: Radio },
  { id: 'journal', label: 'Trading Journal', icon: NotebookPen },
  { id: 'studio', label: 'Backtesting Studio', icon: ChartCandlestick },
  { id: 'analytics', label: 'Performance Analytics', icon: BarChart3 },
  { id: 'calendar', label: 'Trading Calendar', icon: CalendarDays },
  { id: 'review', label: 'Weekly Review', icon: ListChecks },
  { id: 'charts', label: 'Charts', icon: Activity },
  { id: 'market', label: 'Market Data Center', icon: Database },
  { id: 'accounts', label: 'Trading Accounts', icon: Wallet },
  { id: 'research', label: 'Research Lab', icon: FlaskConical },
  { id: 'settings', label: 'Settings', icon: Settings2 },
] as const

const groups = [
  { title: 'Workspace', items: pages.slice(0, 4) },
  { title: 'Intelligence', items: pages.slice(4, 7) },
  { title: 'Manage', items: pages.slice(7) },
]
const mobileIds = ['overview', 'live', 'charts', 'journal', 'studio', 'analytics']
type Page = (typeof pages)[number]['id']
const getRoute = () => window.location.hash.slice(1).split('/')
const authRedirect = new URLSearchParams(window.location.search)
if (!window.location.hash && (authRedirect.has('code') || authRedirect.has('recovery'))) window.location.hash = 'accounts'
const link = (page: Page) => '#' + page
const dateFormat = (timezone: string) => new Intl.DateTimeFormat('en-GB', { timeZone: timezone, day: '2-digit', month: 'short', year: 'numeric' })
const localDay = (timestamp: string, timeZone: string) => new Intl.DateTimeFormat('sv-SE', { timeZone, dateStyle: 'short' }).format(new Date(timestamp))
const polarity = (value: number) => value < 0 ? 'negative' : value > 0 ? 'positive' : ''

function PanelHead({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) {
  return <div className="panel-head"><div><h2>{title}</h2>{sub && <p>{sub}</p>}</div>{children}</div>
}

function TradesTable({ trades, timezone }: { trades: Trade[]; timezone: string }) {
  if (!trades.length) return <div className="empty">No trades match these filters.</div>
  return <div className="table-scroll"><table>
    <thead><tr><th>Instrument</th><th>Direction</th><th>Session</th><th>Closed</th><th>Net P&L</th></tr></thead>
    <tbody>{trades.map(trade => <tr key={trade.id}>
      <td><a className="trade-symbol" href={'#journal/' + trade.id}><span className="instrument-dot">{trade.symbol.slice(0, 2)}</span>{trade.symbol}</a></td>
      <td><span className={'direction ' + (trade.side === 'Buy' ? 'positive' : 'negative')}>{trade.side === 'Buy' ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}{trade.side}</span></td>
      <td>{trade.session}</td><td>{dateFormat(timezone).format(new Date(trade.closed_at))}</td>
      <td className={'numeric ' + polarity(net(trade))}>{money(net(trade), true)}</td>
    </tr>)}</tbody>
  </table></div>
}

function Performance({ trades, field }: { trades: Trade[]; field: 'symbol' | 'session' }) {
  const rows = breakdown(trades, field)
  const max = Math.max(1, ...rows.map(([, row]) => Math.abs(row.pnl)))
  return rows.length ? <div className="performance-list">{rows.map(([name, row]) =>
    <div className="bar-row" key={name}><div><span>{name}</span><span className={'numeric ' + polarity(row.pnl)}>{money(row.pnl, true)}</span></div><div className="bar-track"><div className={row.pnl < 0 ? 'loss-fill' : 'gain-fill'} style={{ width: Math.abs(row.pnl) / max * 100 + '%' }} /></div></div>
  )}</div> : <div className="empty">No closed trades in this selection.</div>
}

function download(trades: Trade[]) {
  const header = 'ID,Instrument,Direction,Session,Closed UTC,Gross USD,Costs USD,Net USD'
  const rows = trades.map(t => [t.id, t.symbol, t.side, t.session, t.closed_at, (t.gross_cents / 100).toFixed(2), (t.costs_cents / 100).toFixed(2), net(t).toFixed(2)].join(','))
  const url = URL.createObjectURL(new Blob([[header, ...rows].join('\r\n')], { type: 'text/csv' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = 'tradelab-demo-trades.csv'
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function Journal({ trades, timezone, detail, allTrades }: { trades: Trade[]; allTrades: Trade[]; timezone: string; detail?: string }) {
  const [query, setQuery] = useState('')
  const [outcome, setOutcome] = useState('all')
  const [order, setOrder] = useState('newest')
  const [page, setPage] = useState(0)
  if (detail) {
    const trade = allTrades.find(item => String(item.id) === detail)
    return <section className="panel detail"><PanelHead title={trade ? trade.symbol + ' · Trade #' + trade.id : 'Trade unavailable'}><a className="quiet" href="#journal"><ArrowLeft size={15} /> Journal</a></PanelHead>
      {trade && <><TradesTable trades={[trade]} timezone={timezone} /><dl className="definitions">
        <div><dt>Gross P&L</dt><dd>{money(trade.gross_cents / 100, true)}</dd></div>
        <div><dt>Trading costs</dt><dd>{money(trade.costs_cents / 100)}</dd></div>
        <div><dt>Holding time</dt><dd>{trade.holding_minutes} min</dd></div>
      </dl></>}
    </section>
  }
  const shown = trades.filter(t => (t.symbol + ' ' + t.session + ' ' + t.side).toLowerCase().includes(query.toLowerCase()) &&
    (outcome === 'all' || (outcome === 'win' ? net(t) > 0 : outcome === 'loss' ? net(t) < 0 : net(t) === 0)))
  if (order === 'newest') shown.reverse()
  if (order === 'pnl') shown.sort((a, b) => net(b) - net(a))
  const size = 12
  const current = Math.min(page, Math.max(0, Math.ceil(shown.length / size) - 1))
  return <section className="panel">
    <PanelHead title="Closed trades" sub={shown.length + ' matching records'}><button className="quiet" onClick={() => download(shown)}><Download size={15} /> Export CSV</button></PanelHead>
    <div className="journal-filters">
      <input aria-label="Search trades" placeholder="Search instruments, sessions or sides" value={query} onInput={e => { setQuery(e.currentTarget.value); setPage(0) }} />
      <select aria-label="Outcome" value={outcome} onChange={e => { setOutcome(e.target.value); setPage(0) }}><option value="all">All outcomes</option><option value="win">Wins</option><option value="loss">Losses</option><option value="even">Breakeven</option></select>
      <select aria-label="Sort trades" value={order} onChange={e => { setOrder(e.target.value); setPage(0) }}><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="pnl">Highest P&L</option></select>
    </div>
    <TradesTable trades={shown.slice(current * size, (current + 1) * size)} timezone={timezone} />
    <div className="pagination"><button className="quiet" disabled={!current} onClick={() => setPage(current - 1)}><ChevronLeft size={15} /> Previous</button><span>Page {current + 1} of {Math.max(1, Math.ceil(shown.length / size))}</span><button className="quiet" disabled={(current + 1) * size >= shown.length} onClick={() => setPage(current + 1)}>Next <ChevronRight size={15} /></button></div>
  </section>
}

function Calendar({ trades, timezone, compact = false, initialDate = '' }: { trades: Trade[]; timezone: string; compact?: boolean; initialDate?: string }) {
  const [month, setMonth] = useState(initialDate.slice(0, 7) || '2026-11')
  const [selected, setSelected] = useState(initialDate)
  const dayDetails = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!selected) return
    const frame = requestAnimationFrame(() => dayDetails.current?.scrollIntoView({
      block: 'nearest',
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    }))
    return () => cancelAnimationFrame(frame)
  }, [selected])
  const [year, monthNumber] = month.split('-').map(Number)
  const first = new Date(Date.UTC(year, monthNumber - 1, 1))
  const count = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()
  const byDate = new Map<string, Trade[]>()
  for (const trade of trades) {
    const date = localDay(trade.closed_at, timezone)
    const existing = byDate.get(date)
    if (existing) existing.push(trade)
    else byDate.set(date, [trade])
  }
  const shift = (delta: number) => { setMonth(new Date(Date.UTC(year, monthNumber - 1 + delta, 1)).toISOString().slice(0, 7)); setSelected('') }
  const days = Array.from({ length: count }, (_, index) => {
    const date = month + '-' + String(index + 1).padStart(2, '0')
    const tradesForDay = byDate.get(date) ?? []
    return { date, count: tradesForDay.length, pnl: tradesForDay.reduce((sum, trade) => sum + net(trade), 0) }
  })
  const label = first.toLocaleDateString('en', { timeZone: 'UTC', month: 'long', year: 'numeric' })
  const monthly = summarize(trades.filter(t => localDay(t.closed_at, timezone).startsWith(month)))
  return <section className={'panel calendar ' + (compact ? 'compact' : '')}>
    <PanelHead title={compact ? 'Trading calendar' : label} sub={compact ? label : money(monthly.total, true) + ' · ' + monthly.count + ' closed trades'}>
      {compact ? <a className="icon" aria-label="Open trading calendar" href="#calendar"><ArrowRight size={16} /></a> : <div className="period-controls"><button className="icon" aria-label="Previous month" onClick={() => shift(-1)}><ChevronLeft size={16} /></button><button className="icon" aria-label="Next month" onClick={() => shift(1)}><ChevronRight size={16} /></button></div>}
    </PanelHead>
    <CalendarGlassCards key={month} days={days} selected={selected} onSelect={setSelected} />
    {selected && <div ref={dayDetails}><PanelHead title={'Trades on ' + selected} /><TradeCarousel key={selected} trades={byDate.get(selected) ?? []} timezone={timezone} /></div>}
  </section>
}

function Overview({ data, trades, light, timezone }: { data: Workspace; trades: Trade[]; light: boolean; timezone: string }) {
  const [chartMode, setChartMode] = useState<'equity' | 'pnl'>('equity')
  const summary = useMemo(() => summarize(trades, data.starting_balance), [trades, data.starting_balance])
  const account = useMemo(() => summarize(data.trades, data.starting_balance), [data])
  const points = useMemo(() => chartMode === 'equity' ? summary.points : summary.points.map(point => ({ ...point, value: point.value - data.starting_balance })), [chartMode, summary, data.starting_balance])
  const cards = [
    { label: 'Account balance', icon: Wallet, value: money(data.starting_balance + account.total), note: 'USD · Demo account' },
    { label: 'Net P&L', icon: Activity, value: money(summary.total, true), color: polarity(summary.total), note: 'After trading costs' },
    { label: 'Win rate', icon: BarChart3, value: summary.winRate === null ? '—' : summary.winRate.toFixed(1) + '%', note: summary.wins + ' wins / ' + summary.count + ' trades' },
    { label: 'Profit factor', icon: ChartCandlestick, value: summary.profitFactor?.toFixed(2) ?? '—', note: 'Based on net outcomes' },
  ]
  return <>
    <div className="metric-strip">{cards.map(card => <div className="metric" key={card.label}><div className="metric-label"><card.icon size={15} />{card.label}</div><div className={'metric-value numeric ' + (card.color || '')}>{card.value}</div><div className="metric-note">{card.note}</div></div>)}</div>
    <div className="dashboard-grid">
      <section className="panel equity-panel">
        <PanelHead title="Account performance" sub={chartMode === 'equity' ? 'Starting balance + realized results in selection' : 'Net realized P&L in selection'}>
          <div className="segmented"><button aria-pressed={chartMode === 'equity'} onClick={() => setChartMode('equity')}>Equity</button><button aria-pressed={chartMode === 'pnl'} onClick={() => setChartMode('pnl')}>P&L</button></div>
        </PanelHead>
        <div className="chart-stat"><strong className="numeric">{money(chartMode === 'equity' ? data.starting_balance + summary.total : summary.total, chartMode === 'pnl')}</strong><span className={'numeric ' + polarity(summary.total)}>{money(summary.total, true)} realized</span></div>
        <Chart light={light} points={points} />
      </section>
      <section className="panel instruments"><PanelHead title="Instrument performance" sub="Net P&L by symbol" /><Performance trades={trades} field="symbol" /><a className="panel-link" href="#analytics">View analytics <ArrowRight size={14} /></a></section>
      <section className="panel recent"><PanelHead title="Recent trades" sub="Latest closed trades in this selection"><a className="quiet" href="#journal">Open journal <ArrowRight size={14} /></a></PanelHead><TradesTable trades={trades.slice(-5).reverse()} timezone={timezone} /></section>
      <Calendar compact trades={trades} timezone={timezone} />
    </div>
  </>
}

const descriptions: Record<Page, string> = {
  overview: 'Track your trading performance and account activity.',
  live: 'Monitor open positions, pending orders and connection status.',
  journal: 'Explore and export closed trades from your workspace.',
  studio: 'Historical chart replay and simulated trading.',
  analytics: 'Measure returns, trading costs and risk across your closed trades.',
  calendar: 'Explore realized performance by trading day.',
  review: 'Review the results of the latest full trading week in the demo dataset.',
  charts: 'Explore historical candles and current market snapshots.',
  market: 'Discover instruments and manage historical data for charting and replay.',
  accounts: 'View your account and connection information.',
  research: 'Research tools for analyzing trading results.',
  settings: 'Manage display preferences for this browser.',
}

function Stats({ trades, balance }: { trades: Trade[]; balance: number }) {
  const m = summarize(trades, balance)
  const metrics: [string, string][] = [
    ['Net P&L', money(m.total, true)], ['Closed trades', String(m.count)],
    ['Winners / losers / breakeven', [m.wins, m.losses, m.breakeven].join(' / ')],
    ['Win rate', m.winRate === null ? '—' : m.winRate.toFixed(1) + '%'],
    ['Profit factor', m.profitFactor?.toFixed(2) ?? '—'],
    ['Expectancy', m.expectancy === null ? '—' : money(m.expectancy)],
    ['Maximum realized drawdown', money(m.drawdown)], ['Trading costs', money(m.costs)],
    ['Average winner', m.averageWin === null ? '—' : money(m.averageWin)],
    ['Average loser', m.averageLoss === null ? '—' : money(m.averageLoss)],
    ['Average holding duration', m.averageDuration === null ? '—' : m.averageDuration.toFixed(0) + ' min'],
  ]
  return <dl className="definitions">{metrics.map(([key, value]) => <div key={key}><dt>{key}</dt><dd className="numeric">{value}</dd></div>)}</dl>
}

function App() {
  const [[route, detail], setRoute] = useState(getRoute)
  const page = pages.find(entry => entry.id === route) ?? pages[0]
  const [theme, setTheme] = useState(() => localStorage.getItem('tradelab.theme') === 'dark' ? 'dark' : 'light')
  const [timezone, setTimezone] = useState(() => localStorage.getItem('tradelab.zone') || 'Africa/Lagos')
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('tradelab.collapsed') === 'true')
  const [online, setOnline] = useState(navigator.onLine)
  const [range, setRange] = useState('all')
  const [symbol, setSymbol] = useState('all')
  const [command, setCommand] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const focusHeading = useRef(false)
  const query = useQuery<Workspace>({
    queryKey: ['demo'],
    queryFn: async ({ signal }) => {
      const response = await fetch('/api/demo', { signal })
      if (!response.ok) throw new Error('Could not load the demo workspace.')
      return response.json()
    },
    staleTime: 60_000,
  })
  const data = query.data
  const symbols = useMemo(() => [...new Set(data?.trades.map(trade => trade.symbol))].sort(), [data])
  const trades = useMemo(() => {
    const all = data?.trades ?? []
    const last = all.at(-1)
    if (!last) return all
    const cutoff = Date.parse(last.closed_at) - Number(range) * 86400000
    return all.filter(trade => (symbol === 'all' || trade.symbol === symbol) && (range === 'all' || Date.parse(trade.closed_at) >= cutoff))
  }, [data, range, symbol])
  useEffect(() => {
    function handleHash() { setRoute(getRoute()); window.scrollTo(0, 0) }
    function shortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setCommand('')
        if (!dialog.current?.open) dialog.current?.showModal()
      }
    }
    const updateConnection = () => setOnline(navigator.onLine)
    window.addEventListener('online', updateConnection)
    window.addEventListener('offline', updateConnection)
    window.addEventListener('hashchange', handleHash)
    window.addEventListener('keydown', shortcut)
    return () => {
      window.removeEventListener('online', updateConnection)
      window.removeEventListener('offline', updateConnection)
      window.removeEventListener('hashchange', handleHash)
      window.removeEventListener('keydown', shortcut)
    }
  }, [])
  useEffect(() => {
    if (!focusHeading.current) return
    focusHeading.current = false
    heading.current?.focus()
  }, [route, detail])
  useEffect(() => { document.documentElement.dataset.theme = theme; localStorage.setItem('tradelab.theme', theme) }, [theme])
  useEffect(() => { localStorage.setItem('tradelab.zone', timezone) }, [timezone])
  useEffect(() => { localStorage.setItem('tradelab.collapsed', String(collapsed)) }, [collapsed])
  const toggleTheme = () => setTheme(theme === 'light' ? 'dark' : 'light')
  const privateAccount = (page.id === 'journal' || page.id === 'analytics') && detail?.startsWith('mt5-')
  const showFilters = !privateAccount && ['overview', 'journal', 'analytics', 'calendar'].includes(page.id)
  const commands = pages.filter(entry => entry.label.toLowerCase().includes(command.toLowerCase()))
  const navigateInstrument = () => { dialog.current?.close(); window.location.hash = 'market/' + encodeURIComponent(command.trim()) }
  const navigateCommand = (id: Page) => {
    dialog.current?.querySelector('input')?.blur()
    dialog.current?.close()
    if (route === id && !detail) heading.current?.focus()
    else {
      focusHeading.current = true
      window.location.hash = id
    }
  }

  function renderPage(workspace: Workspace) {
    switch (page.id) {
      case 'overview': return <Overview data={workspace} trades={trades} light={theme === 'light'} timezone={timezone} />
      case 'journal': return <Journal trades={trades} allTrades={workspace.trades} timezone={timezone} detail={detail} />
      case 'calendar': return <Calendar key={detail ?? 'month'} trades={trades} timezone={timezone} initialDate={detail} />
      case 'analytics': return <>
        <section className="panel"><PanelHead title="Trading statistics" sub="Realized results · USD" /><Stats trades={trades} balance={workspace.starting_balance} /></section>
        <div className="analysis-grid"><section className="panel"><PanelHead title="By instrument" /><Performance trades={trades} field="symbol" /></section><section className="panel"><PanelHead title="By session" /><Performance trades={trades} field="session" /></section></div>
      </>
      case 'review': {
        const sample = workspace.trades.filter(trade => {
          const day = localDay(trade.closed_at, timezone)
          return day >= '2026-11-23' && day <= '2026-11-29'
        })
        return <section className="panel"><PanelHead title="23–29 November 2026" sub="Synthetic weekly sample · USD" /><Stats trades={sample} balance={workspace.starting_balance} /><p className="section-foot">Small samples can produce unstable estimates. Scheduled reports are unavailable.</p></section>
      }
      case 'live': return <div className="analysis-grid"><section className="panel"><PanelHead title="Open positions" /><div className="empty">The demo workspace has no open positions.</div></section><section className="panel"><PanelHead title="Pending orders" /><div className="empty">The demo workspace has no pending orders.</div></section></div>
      case 'accounts': return null
      case 'studio':
      case 'market':
      case 'charts': return null
      case 'research': return <section className="panel"><PanelHead title="Research tools" /><div className="empty">Dedicated research tools are unavailable. <a href="#analytics">Open performance analytics <ArrowRight size={14} /></a></div></section>
      case 'settings': return <section className="panel"><PanelHead title="Display preferences" /><div className="settings-form"><label>Theme <select value={theme} onChange={e => setTheme(e.target.value === 'light' ? 'light' : 'dark')}><option value="dark">Dark</option><option value="light">Light</option></select></label><label>Timezone <select value={timezone} onChange={e => setTimezone(e.target.value)}>{['Africa/Lagos','UTC','Europe/London','America/New_York','Asia/Tokyo'].map(zone => <option key={zone}>{zone}</option>)}</select></label></div></section>
    }
  }

  return <div className={'shell ' + (collapsed ? 'collapsed' : '')}>
    <aside className="sidebar">
      <a href="#overview" className="brand"><span className="brand-mark"><Activity size={21} strokeWidth={2.6} /></span><span>Edge<span>Aura</span></span></a>
      <button className="account-button" onClick={() => { window.location.hash = 'accounts' }} title="EdgeAura Demo account">
        <span className="account-icon"><Wallet size={16} /></span><span className="account-copy"><strong>EdgeAura Demo</strong><small>USD · Demo account</small></span><ChevronDown className="account-chevron" size={15} />
      </button>
      <nav aria-label="Main navigation">{groups.map(group => <div className="nav-group" key={group.title}>
        <div className="nav-title">{group.title}</div>
        {group.items.map(item => <a title={item.label} aria-current={page.id === item.id ? 'page' : undefined} key={item.id} href={link(item.id)}><item.icon size={17} strokeWidth={1.75} /><span>{item.label}</span></a>)}
      </div>)}</nav>
      <div className="sidebar-footer"><button className="icon collapse-button" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => setCollapsed(!collapsed)}>{collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}</button><span>Collapse sidebar</span></div>
    </aside>
    <div className="main-area">
      <header className="topbar">
        <div className="breadcrumb"><a className="mobile-brand" href="#overview"><Activity size={20} /></a><span>Workspace</span><ChevronRight size={13} /><strong>{page.label}</strong></div>
        <div className="global-actions">
          <button className="command-button" aria-label="Open command menu" onClick={() => { setCommand(''); dialog.current?.showModal() }}><Search size={15} /><span>Search anything…</span><kbd><Command size={11} /> K</kbd></button>
          <span className="status"><i /> {privateAccount || page.id === 'accounts' ? 'Account workspace' : 'Demo workspace'}</span>
          <button className="icon theme-button" aria-label={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'} onClick={toggleTheme}>{theme === 'light' ? <Moon size={17} /> : <Sun size={17} />}</button>
          <a className="avatar" href="#settings" aria-label="Settings">EA</a>
        </div>
      </header>
      <main id="main-content">
        <motion.div key={"heading-" + page.id} className="page-heading" initial={{ opacity: 0.75 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }}><div><h1 ref={heading} tabIndex={-1}>{page.label}</h1><p>{descriptions[page.id]}</p></div>
          {showFilters && <div className="global-filters"><label><ChartCandlestick size={15} /><select aria-label="Instrument" value={symbol} onChange={event => setSymbol(event.target.value)}><option value="all">All instruments</option>{symbols.map(ticker => <option key={ticker}>{ticker}</option>)}</select></label>
            <label><CalendarDays size={15} /><select aria-label="Date range" value={range} onChange={event => setRange(event.target.value)}><option value="all">All dates</option><option value="7">Last 7 sample days</option><option value="14">Last 14 sample days</option></select></label></div>}
        </motion.div>
        {page.id === 'studio' || page.id === 'market' || page.id === 'charts' ?
          <div className="demo-bar"><CircleHelp size={15} /><span><strong>{page.id === 'studio' ? 'Simulation workspace' : 'Local market library'}</strong><span className="demo-description"> · Historical datasets are separate from brokerage records.</span></span><a href={page.id === 'studio' ? '#market' : '#studio'}>{page.id === 'studio' ? 'Manage datasets' : 'Open Studio'} <ArrowRight size={14} /></a></div>
          : page.id === 'live' ? <div className="demo-bar"><CircleHelp size={15} /><span><strong>Demo preview</strong><span className="demo-description"> · Pair a terminal in Trading Accounts to view its open positions and pending orders there.</span></span><a href="#accounts">Set up MT5 <ArrowRight size={14} /></a></div>
          : privateAccount || page.id === 'accounts' ? null : <div className="demo-bar"><CircleHelp size={15} /><span><strong>Demo environment</strong><span className="demo-description"> · Synthetic trading data. No broker connected.</span></span><a href="#accounts">Account details <ArrowRight size={14} /></a></div>}
        {!online && <div className="demo-bar" role="status">Offline · Live connections and fresh records are unavailable.</div>}
        <motion.div key={"content-" + page.id} initial={{ opacity: 0.8 }} animate={{ opacity: 1 }} transition={{ duration: 0.18 }}>
        {(page.id === 'journal' || page.id === 'analytics') && <Suspense fallback={null}>
          <MT5Journal identifier={detail?.startsWith('mt5-') ? detail.slice(4) : undefined} analytics={page.id === 'analytics'} />
        </Suspense>}
        {(page.id === 'journal' || page.id === 'analytics') && detail?.startsWith('mt5-') ? null : page.id === 'accounts' ? null : page.id === 'studio' ? <Suspense fallback={<div className="empty">Loading replay studio…</div>}><Studio key={detail ?? 'local'} initialDataset={detail} light={theme === 'light'} timezone={timezone} /></Suspense> : page.id === 'charts' ? <Suspense fallback={<div className="empty">Loading charts…</div>}><Charts key={detail} initialDataset={detail} light={theme === 'light'} timezone={timezone} /></Suspense> : page.id === 'market' ? <Suspense fallback={<div className="empty">Loading market data…</div>}><MarketDataCenter key={detail} initialSearch={detail ? new URLSearchParams('q=' + detail).get('q') || '' : ''} /></Suspense> : query.isPending && online ? <div className="panel empty" role="status">Loading workspace…</div> : query.isError || !data
          ? <div className="panel empty" role="alert">{online ? 'The demo API is unavailable.' : 'Demo records are unavailable offline.'} <button className="quiet" onClick={() => query.refetch()}>Retry</button></div>
          : renderPage(data)}
        {page.id === 'accounts' && <Suspense fallback={<div className="empty">Loading private accounts…</div>}><Accounts /></Suspense>}
        </motion.div>
        <footer className="workspace-footer"><a href="/">EdgeAura home</a><span>{timezone}{privateAccount || page.id === 'accounts' ? '' : ' · USD'}</span></footer>
      </main>
    </div>
    <nav className="mobile-nav" aria-label="Mobile navigation">
      {pages.filter(item => mobileIds.includes(item.id)).map(item => <a key={item.id} href={link(item.id)} aria-current={page.id === item.id ? 'page' : undefined}><item.icon size={19} />{({ overview: 'Overview', live: 'Live', charts: 'Charts', journal: 'Journal', studio: 'Studio', analytics: 'Analytics' } as Record<string, string>)[item.id]}</a>)}
    </nav>
    <dialog ref={dialog} aria-label="Command menu">
      <div className="command-search"><Search size={19} /><input autoFocus aria-label="Find a page" placeholder="Find a page…" value={command} onInput={e => setCommand(e.currentTarget.value)} onKeyDown={event => { if (event.key === 'Enter' && (commands[0] || command.trim())) { event.preventDefault(); if (commands[0]) navigateCommand(commands[0].id); else navigateInstrument() } }} /><button aria-label="Close command menu" className="icon" onClick={() => dialog.current?.close()}><X size={17} /></button></div>
      <motion.div className="command-list" layoutScroll>{commands.map(item => <button key={item.id} onClick={() => navigateCommand(item.id)}><item.icon size={16} />{item.label}<ChevronRight size={14} /></button>)}{command.trim() && <button onClick={navigateInstrument}><Search size={16} />Search instruments for “{command.trim()}”<ChevronRight size={14} /></button>}</motion.div>
    </dialog>
  </div>
}

function SiteRouter() {
  const [route, setRoute] = useState(() => getRoute()[0])
  useEffect(() => {
    const updateRoute = () => setRoute(getRoute()[0])
    window.addEventListener('hashchange', updateRoute)
    return () => window.removeEventListener('hashchange', updateRoute)
  }, [])

  const path = window.location.pathname.split('/').filter(Boolean).join('/')
  if (path === 'sign-in' || path === 'sign-up' || path === 'forgot-password') return <AuthPage mode={path} />
  if (path === 'features') return <Landing pages={pages} />
  if (path) return <MissingPage />
  if (pages.some(page => page.id === route)) return <App />
  if (route === 'features' || route === 'workspace') return <Landing pages={pages} />
  return <LandingPage />
}

const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={client}>
    <MotionConfig reducedMotion="user">
      <SiteRouter />
      <PaletteToggle />
    </MotionConfig>
  </QueryClientProvider>,
)
