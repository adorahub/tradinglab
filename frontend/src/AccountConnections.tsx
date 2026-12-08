import { tradingPlatforms, type AccountProvider } from './accountProviders'
import ProviderPicker from './ProviderPicker'
import { useRef, useState, type FormEvent } from 'react'
import type { Session } from '@supabase/supabase-js'
import { useQuery } from '@tanstack/react-query'
import { motion } from 'motion/react'
import { ArrowUpRight, Cable, Check, Copy, Download, Plus, RefreshCw, ShieldCheck, X } from 'lucide-react'
import { accountApi, accountKey, accountMoney, brokerDate, categories, dateLabel, orderTypes, type MT5Account, type Pairing, type PositionUpdate } from './mt5Accounts'
import './accounts.css'

const labels: Record<MT5Account['status'], string> = {
  awaiting: 'Awaiting terminal', unpaired: 'Needs pairing', connected: 'Connected',
  synchronizing: 'Synchronizing', disconnected: 'Disconnected', error: 'Error',
}
const plain = (value: number | null | undefined) => value ?? 'Unknown'

function TerminalRecords({ account, session }: { account: MT5Account; session: Session }) {
  const [changesOpen, setChangesOpen] = useState(false)
  const changes = useQuery({
    queryKey: ['mt5-levels', session.user.id, account.id],
    queryFn: ({ signal }) => accountApi<PositionUpdate[]>(session, '/' + account.id + '/position-updates', { signal }),
    enabled: changesOpen, retry: false,
  })
  const snapshot = account.snapshot
  if (!snapshot) return <p className="mt5-muted">Position and order data will appear after the terminal sends its first snapshot.</p>
  return <div className="mt5-records">
    <details><summary>Open positions <strong>{snapshot.positions.length}{snapshot.positions_complete ? '' : '+'}</strong></summary>
      {!snapshot.positions_complete && <p className="mt5-muted">The terminal reported a partial position list.</p>}
      {!snapshot.positions.length ? <p className="mt5-muted">No positions in the last snapshot.</p> :
        <div className="table-scroll"><table><thead><tr><th>Instrument</th><th>Side</th><th>Lots</th><th>Opened · broker clock</th><th>Entry</th><th>Current</th><th>SL / TP</th><th>Broker P&L</th></tr></thead><tbody>
          {snapshot.positions.map(item => <tr key={item.ticket}><td>{item.symbol}</td><td>{item.kind === 0 ? 'Buy' : item.kind === 1 ? 'Sell' : 'Unknown'}</td><td>{item.volume}</td><td>{brokerDate(item.opened_msc)}</td><td>{item.entry_price}</td><td>{item.current_price}</td><td>{plain(item.stop_loss)} / {plain(item.take_profit)}</td><td>{accountMoney(item.profit, account.currency)}</td></tr>)}
        </tbody></table></div>}
    </details>
    <details><summary>Pending orders <strong>{snapshot.orders.length}{snapshot.orders_complete ? '' : '+'}</strong></summary>
      {!snapshot.orders_complete && <p className="mt5-muted">The terminal reported a partial order list.</p>}
      {!snapshot.orders.length ? <p className="mt5-muted">No pending orders in the last snapshot.</p> :
        <div className="table-scroll"><table><thead><tr><th>Instrument</th><th>Order</th><th>Lots left</th><th>Placed · broker clock</th><th>Price</th><th>Stop-limit price</th><th>SL / TP</th></tr></thead><tbody>
          {snapshot.orders.map(item => <tr key={item.ticket}><td>{item.symbol}</td><td>{orderTypes[item.kind] ?? 'Unknown'}</td><td>{item.volume}</td><td>{brokerDate(item.placed_msc)}</td><td>{item.price}</td><td>{plain(item.stop_limit_price)}</td><td>{plain(item.stop_loss)} / {plain(item.take_profit)}</td></tr>)}
        </tbody></table></div>}
    </details>
    <details onToggle={event => setChangesOpen(event.currentTarget.open)}><summary>Observed stop and target changes</summary>
      {changes.isPending ? <p className="mt5-muted">Loading observed changes…</p>
        : changes.isError ? <p role="alert">{changes.error.message} <button className="quiet" onClick={() => changes.refetch()}>Retry</button></p>
        : !changes.data?.length ? <p className="mt5-muted">No stop or target changes observed between snapshots.</p>
        : <div className="table-scroll"><table><thead><tr><th>Position</th><th>Observed at</th><th>Stop loss</th><th>Take profit</th></tr></thead><tbody>
          {changes.data.map((item, index) => <tr key={index}><td>{item.position_id}</td><td>{dateLabel(item.observed_at)}</td>
            <td>{plain(item.before_levels.stop_loss)} → {plain(item.after_levels.stop_loss)}</td><td>{plain(item.before_levels.take_profit)} → {plain(item.after_levels.take_profit)}</td></tr>)}
        </tbody></table></div>}
    </details>
  </div>
}

function InvestorPassword({ visible, toggle }: { visible: boolean; toggle: () => void }) {
  return <>
    <label>MT5 investor password<input name="investor_password" type={visible ? 'text' : 'password'} autoComplete="new-password" maxLength={256} required /></label>
    <button type="button" className="quiet" aria-pressed={visible} onClick={toggle}>{visible ? 'Hide investor password' : 'Show investor password'}</button>
    <p className="mt5-muted"><ShieldCheck size={14} /> Use only your broker’s investor password. EdgeAura encrypts it and uses it to read trades and balances.</p>
  </>
}

export default function AccountConnections({ session }: { session: Session }) {
  const modal = useRef<HTMLDialogElement>(null)
  const [legacy, setLegacy] = useState<MT5Account | null>(null)
  const [pairing, setPairing] = useState<Pairing | null>(null)
  const [selected, setSelected] = useState<MT5Account | null>(null)
  const [mode, setMode] = useState<'connect' | 'rename' | 'disconnect' | 'rotate'>('connect')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [copy, setCopy] = useState(false)
  const [showToken, setShowToken] = useState(false)
  const [platform, setPlatform] = useState('mt5-hosted')
  const [provider, setProvider] = useState<AccountProvider>()
  const [showPassword, setShowPassword] = useState(false)
  const platformDetails = tradingPlatforms.find(item => item.id === platform)
  const platforms = useQuery({
    queryKey: ['account-platforms', session.user.id],
    queryFn: ({ signal }) => accountApi<{ mt5_hosted: boolean }>(session, '/platforms', { signal }),
    retry: false, refetchInterval: 10000,
  })
  const query = useQuery({
    queryKey: accountKey(session.user.id),
    queryFn: ({ signal }) => accountApi<MT5Account[]>(session, '', { signal }),
    refetchInterval: 5000, retry: false,
  })
  const pairedAccount = query.data?.find(item => item.id === pairing?.id)

  function open(next: typeof mode, account?: MT5Account) {
    setMode(next)
    setPlatform(account ? 'mt5' : 'mt5-hosted')
    setProvider(undefined)
    setShowPassword(false)
    setSelected(account ?? null)
    setLegacy(next === 'connect' ? account ?? null : null)
    setPairing(null)
    setError('')
    setCopy(false)
    setShowToken(false)
    modal.current?.showModal()
  }

  function close() {
    setPairing(null)
    setSelected(null)
    setLegacy(null)
    setCopy(false)
    setError('')
    modal.current?.close()
  }

  async function perform(work: () => Promise<void>) {
    setBusy(true)
    setError('')
    setNotice('')
    try { await work(); await query.refetch() }
    catch (error) { setError(error instanceof Error ? error.message : 'Request failed.') }
    finally { setBusy(false) }
  }

  function connect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (platform !== 'mt5' && (platform !== 'mt5-hosted' || !platforms.data?.mt5_hosted || provider?.mt5 === 'different-platform')) return
    const values = new FormData(event.currentTarget)
    const body = Object.fromEntries(values)
    void perform(async () => {
      if (platform === 'mt5-hosted') {
        await accountApi(session, '/hosted-mt5', { method: 'POST', body: JSON.stringify(body) })
        close()
        setNotice('Hosted account added. Waiting for the first MT5 synchronization.')
        return
      }
      setPairing(await accountApi<Pairing>(session, legacy ? '/' + legacy.id + '/pair' : '', {
        method: 'POST', body: JSON.stringify(body),
      }))
    })
  }

  function action(account: MT5Account, command: 'sync' | 'disconnect' | 'rotate') {
    void perform(async () => {
      if (command === 'rotate') {
        setPairing(await accountApi<Pairing>(session, '/' + account.id + '/rotate', { method: 'POST' }))
      } else {
        await accountApi(session, '/' + account.id + '/' + command, { method: 'POST' })
        if (command === 'disconnect') close()
        setNotice(command === 'sync' ? 'History sync requested. It starts the next time the connector checks in.' : 'Disconnected. Connection access has been revoked.')
      }
    })
  }

  return <div className="mt5-workspace">
    <section className="panel mt5-banner">
      <div className="mt5-intro"><Cable size={21} /><div><h2>Broker connections</h2><p>Read-only account monitoring</p></div></div>
      <button className="mt5-primary" type="button" onClick={() => open('connect')}><Plus size={16} /> Connect Account</button>
    </section>

    {notice && <p className="section-foot" role="status">{notice}</p>}
    {error && !modal.current?.open && <p className="section-foot negative" role="alert">{error}</p>}
    {query.isPending ? <section className="panel empty" role="status">Loading your accounts…</section>
      : query.isError ? <section className="panel empty" role="alert">{query.error.message} <button className="quiet" onClick={() => query.refetch()}>Retry</button></section>
      : !query.data?.length ? <section className="panel empty"><h2>No accounts connected</h2><p>Connect an account to see account snapshots and broker history here.</p></section>
      : <div className="mt5-cards">{query.data.map(account => {
        const progress = account.requested === account.acknowledged && account.total != null && account.received != null
        const snapshot = account.snapshot
        return <motion.article key={account.id} className="panel mt5-card" initial={{ opacity: .8 }} animate={{ opacity: 1 }} transition={{ duration: .18 }}>
          <div className="panel-head"><div><h2>{account.label}</h2><p>{account.broker} · {categories[account.category]} · {account.currency}</p>
            {account.broker_login && <p>{account.broker_server} · {account.hosted ? 'Hosted MT5' : 'MT5'} {account.broker_login}</p>}</div>
            <span className={'mt5-status mt5-status--' + account.status}><i />{labels[account.status]}</span>
          </div>
          <dl className="mt5-metrics">
            {[['Balance', snapshot?.balance], ['Equity', snapshot?.equity], ['Floating P&L', snapshot?.floating], ['Realized trade cash flow', account.realized], ['Recorded commission', account.commission], ['Recorded swap', account.swap], ['Recorded execution fees', account.fee]].map(([label, value]) =>
              <div key={String(label)}><dt>{label}</dt><dd className="numeric">{accountMoney(value as number | null | undefined, account.currency)}</dd></div>)}
          </dl>
          <div className="mt5-sync">
            <span>Snapshot {dateLabel(account.snapshot_at)} · Last history sync {dateLabel(account.last_history_at)}</span>
            {account.last_seen_at && <small>Terminal heartbeat {dateLabel(account.last_seen_at)}{account.status === 'disconnected' ? ' · Stored values may be stale' : ''}</small>}
            {progress && <><span>History {account.received}/{account.total} deals received</span>
              {Boolean(account.total) && <progress value={account.received ?? 0} max={account.total ?? 1} aria-label={'History sync for ' + account.label} />}</>}
            {account.hosted && account.status === 'awaiting' && <span>Waiting for EdgeAura to verify your read-only login.</span>}
            {account.hosted && account.status === 'awaiting' && <button type="button" className="quiet" disabled={query.isFetching} onClick={() => query.refetch()}>Check connection</button>}
            {account.status === 'synchronizing' && !progress && <span>Waiting for the connector to acknowledge the history request.</span>}
            {account.error && <p role="alert">{account.error}</p>}
          </div>
          <TerminalRecords account={account} session={session} />
          <div className="mt5-actions">
            {account.status === 'unpaired' ? <button className="quiet" onClick={() => open('connect', account)}>Pair terminal</button>
              : <>
                <button className="quiet" disabled={busy || Boolean(account.revoked_at)} onClick={() => action(account, 'sync')}><RefreshCw size={14} /> Sync history</button>
                <button className="quiet" onClick={() => open('rotate', account)}>{account.hosted || account.revoked_at || account.status === 'disconnected' ? 'Reconnect' : 'Rotate token'}</button>
                {!account.revoked_at && <button className="quiet negative" onClick={() => open('disconnect', account)}>Disconnect</button>}
              </>}
            <button className="quiet" onClick={() => open('rename', account)}>Rename</button>
            <a className="quiet" href={'#journal/mt5-' + account.id}>Journal <ArrowUpRight size={13} /></a>
            <a className="quiet" href={'#analytics/mt5-' + account.id}>Analytics <ArrowUpRight size={13} /></a>
          </div>
        </motion.article>
      })}</div>}
    <dialog ref={modal} className="mt5-dialog" aria-label="MetaTrader 5 account setup" onClose={() => { setPairing(null); setCopy(false); setError('') }}
      onCancel={event => { if (busy) event.preventDefault() }}>
      <div className="panel-head"><div><h2>{pairing ? 'Install and verify your connector' : mode === 'rename' ? 'Rename account' : mode === 'disconnect' ? 'Disconnect account' : mode === 'rotate' ? 'Replace connector token' : 'Connect a trading account'}</h2><p>Read-only access</p></div>
        <button type="button" className="icon" disabled={busy} aria-label="Close account setup" onClick={close}><X size={18} /></button></div>
      {error && <p className="mt5-dialog-note negative" role="alert">{error}</p>}
      {pairing ? <div className="mt5-pairing">
        <p><ShieldCheck size={16} /> Copy the token now. EdgeAura only shows it at creation.</p>
        <label>Connector token <input type={showToken ? "text" : "password"} readOnly value={pairing.token} autoComplete="off" /></label>
        <button className="quiet" onClick={() => setShowToken(!showToken)}>{showToken ? "Hide token" : "Show token"}</button>
        <button className="quiet" onClick={async () => {
          try { await navigator.clipboard.writeText(pairing.token); setCopy(true) }
          catch { setError('Clipboard unavailable. Select and copy the token field manually.') }
        }}>{copy ? <Check size={14} /> : <Copy size={14} />}{copy ? 'Copied' : 'Copy token'}</button>
        <a className="quiet" href="/api/accounts/connector-source" download><Download size={14} /> Download EdgeAuraMonitor.mq5</a>
        <ol>
          <li>Open MetaTrader 5 and sign in there. Open <kbd>File → Open Data Folder</kbd> and place the download in <code>MQL5/Experts</code>.</li>
          <li>Compile it in MetaEditor. In <kbd>Tools → Options → Expert Advisors</kbd>, allow WebRequest for the endpoint origin. {pairing.endpoint.startsWith('http://') && <>For this local test, set <code>AllowLocalHttp</code> to true.</>}</li>
          <li>Attach the EA to one chart. Enter the token, endpoint, and your desired <code>HistoryFrom</code> date. Keep MT5 open.</li>
        </ol>
        <label>Endpoint <input readOnly value={pairing.endpoint.startsWith('/') ? window.location.origin + pairing.endpoint : pairing.endpoint} /></label>
        <p role="status">{pairedAccount ? labels[pairedAccount.status] : 'Awaiting terminal'}{pairedAccount?.last_seen_at ? ' · ' + dateLabel(pairedAccount.last_seen_at) : ''}</p>
        <button className="quiet" disabled={query.isFetching} onClick={() => query.refetch()}>Check connection</button>
      </div> : mode === 'connect' ? <form key={legacy?.id ?? 'new'} className="mt5-form" onSubmit={connect}>
        <label>Platform<select value={platform} disabled={busy} onChange={event => { setPlatform(event.target.value); setShowPassword(false) }}>
          {!legacy && tradingPlatforms.map(item => <option key={item.id} value={item.id}>{item.label} · {item.id === 'mt5-hosted' ? 'hosted investor login' : item.status}</option>)}
          <option value="mt5">MetaTrader 5 · terminal connector</option>
        </select></label>
        {platformDetails && <p className="mt5-provider-summary"><span className="mt5-brand-mark" aria-hidden="true">{platformDetails.mark}</span><span>{platformDetails.label}<br />{platformDetails.status}</span></p>}
        {platform !== 'mt5-hosted' && platform !== 'mt5' ? <p className="mt5-muted">{platform === 'ctrader'
          ? 'cTrader requires read-only authorization through cTrader. This integration is unavailable.'
          : 'This platform is coming soon. EdgeAura does not accept credentials for it yet.'}</p>
          : platform === 'mt5-hosted' && platforms.isError ? <p className="mt5-muted" role="alert">Could not check hosted MT5 availability. <button type="button" className="quiet" onClick={() => platforms.refetch()}>Retry connection check</button></p>
          : platform === 'mt5-hosted' && !platforms.data?.mt5_hosted ? <p className="mt5-muted">{platforms.isPending ? 'Checking hosted availability…' : 'Hosted MT5 is unavailable on this instance. It requires HTTPS and a configured Windows worker.'}</p>
          : <>
        <label>Nickname<input name="label" maxLength={80} required defaultValue={legacy?.label} placeholder="My MT5 account" /></label>
        <label>Account category<select name="category" defaultValue={legacy?.category ?? 'demo'}>{Object.entries(categories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        {platform === 'mt5-hosted' ? <ProviderPicker provider={provider} onSelect={setProvider} /> : <label>Broker<input name="broker" maxLength={120} required defaultValue={legacy?.broker} /></label>}
        {provider?.mt5 !== 'different-platform' && <>
        <label>MT5 account number<input name="broker_login" inputMode="numeric" pattern="[1-9][0-9]{0,19}" required /></label>
        <label>Exact MT5 server<input name="broker_server" maxLength={120} required placeholder="As shown in MetaTrader" /></label>
        <label>Account currency<input name="currency" maxLength={3} pattern="[A-Z]{3}" defaultValue={legacy?.currency ?? 'USD'} required /></label>
        {platform === 'mt5-hosted' && <InvestorPassword visible={showPassword} toggle={() => setShowPassword(!showPassword)} />}
        <button className="mt5-primary" disabled={busy}>{platform === 'mt5-hosted' ? (busy ? 'Connecting…' : 'Connect Account') : busy ? 'Creating token…' : 'Generate connector token'}</button></>}</>}
      </form> : mode === 'rename' && selected ? <form className="mt5-form" onSubmit={event => {
        event.preventDefault()
        const values = new FormData(event.currentTarget)
        void perform(async () => {
          await accountApi(session, '/' + selected.id, { method: 'PATCH', body: JSON.stringify({ label: values.get('label') }) })
          close()
          setNotice('Account renamed.')
        })
      }}><label>Nickname<input name="label" required maxLength={80} defaultValue={selected.label} /></label><button className="mt5-primary" disabled={busy}>Save nickname</button></form>
      : selected?.hosted && mode === 'rotate' ? <form className="mt5-form" onSubmit={event => {
        event.preventDefault()
        const values = new FormData(event.currentTarget)
        void perform(async () => {
          await accountApi(session, '/' + selected.id + '/hosted-reconnect', { method: 'POST', body: JSON.stringify({ investor_password: values.get('investor_password') }) })
          close()
          setNotice('Reconnect queued. Waiting for MT5.')
        })
      }}><InvestorPassword visible={showPassword} toggle={() => setShowPassword(!showPassword)} /><button className="mt5-primary" disabled={busy}>Reconnect read-only account</button></form>
      : selected && <div className="mt5-pairing"><p>{mode === 'disconnect' ? (selected.hosted ? 'The saved investor credential will be deleted. Synced records stay in your account.' : 'The existing token will stop working. Synced records stay in your account.') : 'The existing token will stop working immediately. Paste the replacement token into the EA.'}</p>
        <button className="mt5-primary" disabled={busy} onClick={() => action(selected, mode === 'disconnect' ? 'disconnect' : 'rotate')}>{mode === 'disconnect' ? 'Revoke and disconnect' : 'Replace token'}</button></div>}
    </dialog>
  </div>
}
