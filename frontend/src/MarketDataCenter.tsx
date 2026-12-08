import { useDeferredValue, useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowUpRight, Database, Search, Star, Upload } from 'lucide-react'
import { datasetQuery, intervalLabel, marketFetch, utcDate, type Dataset, type Job, type Product } from './marketData'
import './market-data.css'

const assetClasses = ['Forex', 'Index', 'Index CFD', 'Metal', 'Energy', 'Agriculture', 'Crypto spot', 'Stock', 'Futures', 'ETF', 'Other']
const watchlistKey = 'tradelab.market.watchlist'
const formatDate = (value: number | null) => value === null ? '—' : utcDate(value)

export default function MarketDataCenter({ initialSearch = '' }: { initialSearch?: string }) {
  const cache = useQueryClient()
  const [tab, setTab] = useState<'local' | 'catalog'>('local')
  const [query, setQuery] = useState(initialSearch)
  const [provider, setProvider] = useState('bitstamp')
  const [asset, setAsset] = useState('')
  const [page, setPage] = useState(0)
  const [watchOnly, setWatchOnly] = useState(false)
  const [favorites, setFavorites] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem(watchlistKey) || '[]') } catch { return [] }
  })
  const [product, setProduct] = useState<Product | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const term = useDeferredValue(query)
  const queue = useQuery({
    queryKey: ['market-jobs'],
    queryFn: ({ signal }) => marketFetch<Job[]>('/jobs', { signal }),
    refetchInterval: result => result.state.data?.some(job => ['queued', 'running'].includes(job.status)) ? 1200 : false,
    retry: false,
  })
  const activeJobs = queue.data?.some(job => ['queued', 'running'].includes(job.status)) ?? false
  const history = useQuery({
    ...datasetQuery,
    refetchInterval: activeJobs ? 1500 : false,
  })
  const catalog = useQuery({
    queryKey: ['market-catalog', provider, term, page],
    queryFn: ({ signal }) => marketFetch<{ total: number; instruments: Product[] }>('/catalog?' + new URLSearchParams({ provider, q: term, offset: String(page * 24), limit: '24' }), { signal }),
    enabled: tab === 'catalog',
    retry: false,
    staleTime: 60000,
  })
  const datasets = history.data ?? []
  const matching = datasets.filter(item => (!asset || item.asset_class === asset) && (!watchOnly || favorites.includes(item.id)) &&
    [item.symbol, item.name, item.provider].some(value => value.toLowerCase().includes(term.trim().toLowerCase())))
  const bytes = datasets.reduce((total, item) => total + item.parquet_bytes, 0)
  const count = datasets.reduce((total, item) => total + item.candle_count, 0)

  function favorite(id: string) {
    const next = favorites.includes(id) ? favorites.filter(item => item !== id) : [...favorites, id]
    setFavorites(next)
    try { localStorage.setItem(watchlistKey, JSON.stringify(next)) } catch { /* Storage is optional. */ }
  }

  async function perform(operation: () => Promise<string>) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      setNotice(await operation())
      await Promise.all([cache.invalidateQueries({ queryKey: ['market-datasets'] }), cache.invalidateQueries({ queryKey: ['market-jobs'] })])
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Request failed.')
    } finally {
      setBusy(false)
    }
  }

  async function importFile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    const file = fields.get('file')
    if (!(file instanceof File) || !file.size) return
    const source = String(fields.get('source'))
    const format = file.name.toLowerCase().endsWith('.parquet') ? 'parquet' : source === 'histdata-file' ? 'histdata' : 'csv'
    const params = new URLSearchParams({ format_name: format })
    for (const [key, value] of fields) if (key !== 'file' && typeof value === 'string' && value.trim()) params.set(key, value.trim())
    await perform(async () => {
      const result = await marketFetch<{ candles: number; duplicate_rows: number }>('/import?' + params, { method: 'POST', body: file })
      form.reset()
      setTab('local')
      setQuery('')
      setAsset('')
      setWatchOnly(false)
      return result.candles.toLocaleString() + ' candles imported · ' + result.duplicate_rows + ' duplicate rows folded.'
    })
  }

  function download(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!product) return
    const fields = new FormData(event.currentTarget)
    void perform(async () => {
      await marketFetch('/jobs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
        provider: product.provider, symbol: product.symbol, interval: Number(fields.get('interval')), start: fields.get('start'), end: fields.get('end'),
      }) })
      setProduct(null)
      return 'Historical download queued.'
    })
  }

  function remove(dataset: Dataset) {
    if (!window.confirm('Delete ' + dataset.symbol + ' ' + intervalLabel(dataset.interval) + ' from the local market library?')) return
    void perform(async () => {
      await marketFetch('/datasets/' + encodeURIComponent(dataset.id), { method: 'DELETE' })
      return 'Dataset deleted.'
    })
  }

  return <div className="market-workspace">
    <section className="market-summary panel" aria-label="Market library totals">
      <div><Database size={17} /><span>Local datasets</span><strong>{history.isSuccess ? datasets.length : '—'}</strong></div>
      <div><span>Stored candles</span><strong className="numeric">{history.isSuccess ? count.toLocaleString() : '—'}</strong></div>
      <div><span>Parquet snapshots</span><strong className="numeric">{history.isSuccess ? (bytes / 1024 / 1024).toFixed(2) + ' MiB' : '—'}</strong></div>
    </section>
    {(error || notice) && <div className="panel market-notice" role={error ? 'alert' : 'status'}>{error || notice}</div>}
    <section className="panel">
      <div className="panel-head"><div><h2>Instrument library</h2><p>Feeds stay separate by provider and symbol.</p></div></div>
      <div className="market-controls">
        <div className="segmented">
          <button aria-pressed={tab === 'local'} onClick={() => { setTab('local'); setPage(0) }}>Downloaded</button>
          <button aria-pressed={tab === 'catalog'} onClick={() => { setTab('catalog'); setPage(0); setAsset('') }}>Provider catalog</button>
        </div>
        <label className="market-search"><Search size={15} /><input aria-label="Search instruments" placeholder="Search symbol, name or venue" value={query} onChange={event => { setQuery(event.target.value); setPage(0) }} /></label>
        {tab === 'catalog' && <select aria-label="Data provider" value={provider} onChange={event => { setProvider(event.target.value); setPage(0); setProduct(null) }}>
          <option value="bitstamp">Bitstamp</option><option value="coinbase">Coinbase Exchange</option>
        </select>}
        {tab === 'local' && <select aria-label="Asset class" value={asset} onChange={event => setAsset(event.target.value)}><option value="">All asset classes</option>{assetClasses.map(value => <option key={value}>{value}</option>)}</select>}
        <button className="quiet" aria-pressed={watchOnly} onClick={() => setWatchOnly(!watchOnly)}><Star size={13} /> Watchlist</button>
      </div>
      {tab === 'local' ? history.isError ? <p className="empty" role="alert">{history.error.message} <button className="quiet" onClick={() => history.refetch()}>Retry</button></p>
        : history.isPending ? <p className="empty" role="status">Loading local datasets…</p>
        : matching.length === 0 ? <p className="empty">No matching local datasets. Import a CSV or Parquet file below.</p>
        : <div className="table-scroll"><table className="market-dataset-table"><thead><tr><th>Instrument</th><th>Feed</th><th>Interval</th><th>UTC coverage</th><th>Candles</th><th>Quality</th><th>Actions</th></tr></thead><tbody>
          {matching.map(item => {
            const exportRange = item.earliest !== null && item.latest !== null ? '?start=' + item.earliest + '&end=' + (item.latest + item.interval) : ''
            return <tr key={item.id}>
              <td><strong>{item.symbol}</strong><div>{item.asset_class}</div></td><td data-label="Feed">{item.provider}</td><td data-label="Interval">{intervalLabel(item.interval)}</td>
              <td data-label="UTC coverage" className="numeric">{formatDate(item.earliest)} – {formatDate(item.latest)}</td>
              <td data-label="Candles" className="numeric">{item.candle_count.toLocaleString()}</td>
              <td data-label="Quality">{item.unobserved_buckets === null ? 'Session gaps unclassified' : item.unobserved_buckets.toLocaleString() + ' unobserved slots'}</td>
              <td><div className="market-row-actions">
                <button type="button" className="icon" aria-label={'Watch ' + item.symbol} aria-pressed={favorites.includes(item.id)} onClick={() => favorite(item.id)}><Star size={15} fill={favorites.includes(item.id) ? 'currentColor' : 'none'} /></button>
                {item.candle_count > 1 && <a className="quiet" href={'#charts/' + item.id}>Open chart <ArrowUpRight size={13} /></a>}
                {item.candle_count > 1 && <a className="quiet" href={'#studio/' + item.id}>Backtest</a>}
                {exportRange && item.candle_count <= 200000 && <><a className="quiet" href={'/api/market/datasets/' + item.id + '/export' + exportRange}>CSV</a>
                  <a className="quiet" href={'/api/market/datasets/' + item.id + '/export' + exportRange + '&format_name=parquet'}>Parquet</a></>}
                <button className="quiet" disabled={busy} onClick={() => remove(item)}>Delete</button>
              </div></td>
            </tr>
          })}
        </tbody></table></div>
      : <><div className="market-provider"><strong>{provider === 'bitstamp' ? 'Bitstamp' : 'Coinbase Exchange'}</strong><span>Crypto spot · public REST · coverage starts at first observed candle</span></div>
        {catalog.isError ? <p className="empty" role="alert">{catalog.error.message} <button className="quiet" onClick={() => catalog.refetch()}>Retry</button></p>
          : catalog.isPending ? <p className="empty" role="status">Contacting provider…</p>
          : <><div className="table-scroll"><table><thead><tr><th>Symbol</th><th>Instrument</th><th>Quote</th><th>Tick</th><th>Local status</th><th>Actions</th></tr></thead><tbody>
            {catalog.data.instruments.filter(item => !watchOnly || favorites.includes(item.id)).map(item => <tr key={item.id}>
              <td><strong>{item.symbol}</strong></td><td>{item.name}</td><td>{item.quote_currency}</td><td className="numeric">{item.tick_size ?? '—'}</td>
              <td>{datasets.some(dataset => dataset.symbol === item.symbol && dataset.provider === item.provider && dataset.candle_count > 0) ? 'Downloaded' : 'On demand'}</td>
              <td><div className="market-row-actions">
                <button className="icon" aria-label={'Watch ' + item.symbol} aria-pressed={favorites.includes(item.id)} onClick={() => favorite(item.id)}><Star size={15} fill={favorites.includes(item.id) ? 'currentColor' : 'none'} /></button>
                <button className="quiet" onClick={() => setProduct(item)}>Download</button>
              </div></td>
            </tr>)}
          </tbody></table></div><div className="pagination">
            <button className="quiet" disabled={!page} onClick={() => setPage(page - 1)}>Previous</button>
            <span>{catalog.data.total.toLocaleString()} provider matches</span>
            <button className="quiet" disabled={(page + 1) * 24 >= catalog.data.total} onClick={() => setPage(page + 1)}>Next</button>
          </div></>}
        {product && <form className="market-form" onSubmit={download}>
          <strong>{product.symbol}</strong>
          <label>Start (UTC)<input type="date" required name="start" /></label>
          <label>End (UTC, exclusive)<input type="date" required name="end" /></label>
          <label>Timeframe<select name="interval">{product.timeframes.map(value => <option key={value} value={value}>{intervalLabel(value)}</option>)}</select></label>
          <button className="quiet" disabled={busy}>Queue download</button><button type="button" className="quiet" onClick={() => setProduct(null)}>Close</button>
        </form>}
      </>}
    </section>
    <section className="panel">
      <div className="panel-head"><div><h2>Import market history</h2><p>CSV uses ISO UTC timestamps. Parquet uses Unix seconds. Volume is optional.</p></div></div>
      <form className="market-form" onSubmit={importFile}>
        <label>CSV or Parquet<input type="file" name="file" accept=".csv,.parquet" required /></label>
        <label>File source<select name="source" defaultValue="local"><option value="local">Normalized CSV / Parquet</option>
          <option value="mt5-file">MT5 · normalized export</option><option value="dukascopy-file">Dukascopy · normalized export</option>
          <option value="histdata-file">HistData · Generic ASCII M1</option></select></label>
        <label>Symbol<input name="symbol" placeholder="Provider-specific symbol" required maxLength={40} /></label>
        <label>Asset class<select name="asset_class" defaultValue="Other">{assetClasses.map(value => <option key={value}>{value}</option>)}</select></label>
        <label>Base interval (s)<input name="interval" type="number" defaultValue={60} min={1} max={86400} required /></label>
        <label>Quote currency<input name="quote" pattern="[A-Z0-9]{1,8}" maxLength={8} placeholder="Optional" /></label>
        <label>Units per lot<input name="contract" type="number" step="any" min={0.00000001} placeholder="Optional" /></label>
        <label>Lot step<input name="step" type="number" step="any" min={0.00000001} placeholder="Optional" /></label>
        <button className="quiet" disabled={busy}><Upload size={14} /> Import dataset</button>
      </form>
    </section>
    <section className="panel">
      <div className="panel-head"><div><h2>Download queue</h2><p>Progress measures completed provider time ranges.</p></div></div>
      {queue.isError ? <p className="empty" role="alert">{queue.error.message}</p>
        : queue.isPending ? <p className="empty" role="status">Loading download queue…</p>
        : queue.data?.length ? <ul className="market-jobs">{queue.data.map(job => {
          const fraction = (job.cursor - job.start_time) / (job.end_time - job.start_time)
          return <li key={job.id}><div><strong>{job.dataset}</strong><span>{job.status} · {(fraction * 100).toFixed(0)}%</span>{job.error && <p>{job.error}</p>}</div>
            <progress aria-label={job.dataset + ' progress'} max={1} value={fraction} />
            {job.status !== 'complete' && <button className="quiet" disabled={busy} onClick={() => void perform(async () => {
              const action = job.status === 'paused' || job.status === 'failed' ? 'resume' : 'pause'
              const result = await marketFetch<{ status: string }>('/jobs/' + job.id + '/' + action, { method: 'POST' })
              return 'Download ' + result.status + '.'
            })}>{job.status === 'paused' || job.status === 'failed' ? 'Resume' : 'Pause'}</button>}
          </li>
        })}</ul> : <p className="empty">No downloads queued.</p>}
    </section>
  </div>
}
