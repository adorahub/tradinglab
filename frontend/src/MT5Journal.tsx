import { useQuery } from '@tanstack/react-query'
import './accounts.css'
import AccountActivity from './AccountActivity'
import { accountApi, accountKey, accountMoney, brokerDate, orderTypes, type MT5Account, useAccountSession } from './mt5Accounts'

const exitReasons: Record<number, string> = {
  0: 'Desktop order', 1: 'Mobile order', 2: 'Web order', 3: 'Expert Advisor order',
  4: 'Stop loss', 5: 'Take profit', 6: 'Stop out',
}
function holdingTime(milliseconds: number) {
  const minutes = Math.floor(Math.max(0, milliseconds) / 60000)
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor(minutes / 60) % 24
  return [days && days + 'd', hours && hours + 'h', minutes % 60 + 'm'].filter(Boolean).join(' ')
}

type Fill = { time_msc: number; price: number; volume: number; net: number; deal_ticket: string }
type Trade = {
  id: string; symbol: string; direction: string; opened_msc: number; closed_msc: number
  first_pending_fill_msc?: number | null
  placed_msc: number | null; order_done_msc: number | null; order_kind: number | null
  stop_loss: number | null; take_profit: number | null; exit_stop_loss: number | null; exit_take_profit: number | null
  gross: number; net: number; commission: number; swap: number; fee: number; volume: number
  entry_price: number; exit_price: number; exit_fills: Fill[]; exit_reason: number
}
type Journal = { account: MT5Account; trades: Trade[]; truncated: boolean; incomplete: number }

export default function MT5Journal({ identifier, analytics = false }: { identifier?: string; analytics?: boolean }) {
  const route = analytics ? 'analytics' : 'journal'
  const { ready, session, recovery } = useAccountSession()
  const allowed = Boolean(session && !recovery)
  const accounts = useQuery({
    queryKey: accountKey(session?.user.id ?? ''),
    queryFn: ({ signal }) => accountApi<MT5Account[]>(session!, '', { signal }),
    enabled: allowed, retry: false,
  })
  const query = useQuery({
    queryKey: ['mt5-journal', session?.user.id, identifier],
    queryFn: ({ signal }) => accountApi<Journal>(session!, '/' + identifier + '/journal', { signal }),
    enabled: allowed && Boolean(identifier), retry: false,
  })
  if (!identifier && !allowed) return null
  const dataset = query.data
  const trades = dataset?.trades ?? []
  const net = trades.reduce((sum, item) => sum + item.net, 0)
  const wins = trades.filter(item => item.net > 0)
  const losses = trades.filter(item => item.net < 0)
  const money = (value: number) => accountMoney(value, dataset!.account.currency)
  return <section className="panel mt5-journal">
    <div className="panel-head"><div><h2>{identifier ? 'Broker account' : 'Account filter'}</h2><p>MT5 history is kept separate from the demo journal.</p></div>
      {allowed && <select className="mt5-select" aria-label="Trading account filter" value={identifier ?? ''} onChange={event => {
        window.location.hash = route + (event.target.value ? '/mt5-' + event.target.value : '')
      }}>
        <option value="">Demo workspace</option>
        {identifier && !accounts.data?.some(item => item.id === identifier) && <option value={identifier}>Selected MT5 account</option>}
        {accounts.data?.map(account => <option key={account.id} value={account.id}>{account.label} · {account.currency}</option>)}
      </select>}
    </div>
    {identifier && (!ready ? <div className="empty" role="status">Checking session…</div>
      : !allowed ? <div className="empty"><a href="#accounts">Sign in to view your MT5 records</a>.</div>
      : query.isPending ? <p className="empty" role="status">Loading account history…</p>
      : query.isError ? <p className="empty" role="alert">{query.error.message} <button className="quiet" onClick={() => query.refetch()}>Retry</button></p>
      : dataset && <>
        {(dataset.truncated || dataset.incomplete > 0) && <p className="section-foot">{dataset.incomplete} incomplete position histories omitted.{dataset.truncated ? ' Only the newest 100,000 deal records were evaluated.' : ''}</p>}
        {!trades.length ? <p className="empty">No complete closed trades have been received for {dataset.account.label}.</p>
          : analytics ? <dl className="mt5-metrics">
            {Object.entries({
              'Closed trades': trades.length, 'Wins / losses': wins.length + ' / ' + losses.length,
              'Win rate': (100 * wins.length / trades.length).toFixed(1) + '%',
              'Net P&L': money(net), 'Gross P&L': money(trades.reduce((sum, item) => sum + item.gross, 0)),
              'Commission': money(trades.reduce((sum, item) => sum + item.commission, 0)),
              'Other execution fees': money(trades.reduce((sum, item) => sum + item.fee, 0)),
              'Swap': money(trades.reduce((sum, item) => sum + item.swap, 0)),
            }).map(([label, value]) => <div key={label}><dt>{label}</dt><dd className="numeric">{value}</dd></div>)}
          </dl> : <div className="table-scroll"><table><thead><tr><th>Symbol</th><th>Side</th><th>Opened · broker clock</th><th>Closed · broker clock</th><th>Net P&L</th><th>Execution</th></tr></thead><tbody>
            {trades.map(trade => <tr key={trade.id}><td>{trade.symbol}</td><td>{trade.direction}</td><td>{brokerDate(trade.opened_msc)}</td><td>{brokerDate(trade.closed_msc)}</td><td>{money(trade.net)}</td>
              <td><details className="mt5-history-details"><summary>Details</summary>
                <dl><dt>Order</dt><dd>{trade.order_kind == null ? 'Unknown' : orderTypes[trade.order_kind] ?? 'Unknown'}</dd>
                  <dt>Placed</dt><dd>{brokerDate(trade.placed_msc)}</dd><dt>Order done</dt><dd>{brokerDate(trade.order_done_msc)}</dd>
                  <dt>Pending order first fill</dt><dd>{brokerDate(trade.first_pending_fill_msc ?? null)}</dd>
                  <dt>First recorded fill</dt><dd>{brokerDate(trade.opened_msc)}</dd>
                  <dt>Lots / prices</dt><dd>{trade.volume} · {trade.entry_price} → {trade.exit_price}</dd>
                  <dt>Entry SL / TP</dt><dd>{trade.stop_loss ?? 'Unknown'} / {trade.take_profit ?? 'Unknown'}</dd>
                  <dt>Exit SL / TP</dt><dd>{trade.exit_stop_loss ?? 'Unknown'} / {trade.exit_take_profit ?? 'Unknown'}</dd>
                  <dt>Exit reason</dt><dd>{exitReasons[trade.exit_reason] ?? 'Unknown'}</dd>
                  <dt>Outcome</dt><dd>{trade.net > 0 ? 'Profit' : trade.net < 0 ? 'Loss' : 'Breakeven'}</dd>
                  <dt>Gross P&amp;L</dt><dd>{money(trade.gross)}</dd>
                  <dt>Commission</dt><dd>{money(trade.commission)}</dd>
                  <dt>Swap</dt><dd>{money(trade.swap)}</dd>
                  <dt>Other execution fees</dt><dd>{money(trade.fee)}</dd>
                  <dt>Holding · broker clock</dt><dd>{holdingTime(trade.closed_msc - trade.opened_msc)}</dd>
                  <dt>Recorded exits</dt><dd>{trade.exit_fills.map(fill => <div key={fill.deal_ticket}>{brokerDate(fill.time_msc)} · {fill.volume} lots at {fill.price}</div>)}</dd>
                </dl>
              </details></td></tr>)}
          </tbody></table></div>}
        {!analytics && session && <AccountActivity key={identifier} session={session} id={identifier} currency={dataset.account.currency} />}
      </>)}
  </section>
}
