import { useInfiniteQuery } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { accountApi, accountMoney, brokerDate } from './mt5Accounts'

type Record = {
  deal_ticket: string; broker_time_msc: number; deal_type: number; entry: number
  symbol: string; price: number; volume: number; profit: number; swap: number; commission: number; fee: number
}
type Page = { records: Record[]; next: string | null }

const types = ['Buy fill', 'Sell fill', 'Balance adjustment', 'Credit', 'Charge', 'Correction',
  'Bonus', 'Commission', 'Daily commission', 'Monthly commission', 'Daily agent commission',
  'Monthly agent commission', 'Interest', 'Canceled buy', 'Canceled sell', 'Dividend', 'Franked dividend', 'Tax']
const entries = ['Entry', 'Exit', 'Reversal', 'Close by']

export default function AccountActivity({ session, id, currency }: { session: Session; id: string; currency: string }) {
  const activity = useInfiniteQuery({
    queryKey: ['broker-activity', session.user.id, id],
    initialPageParam: '',
    queryFn: ({ signal, pageParam }) => accountApi<Page>(session, '/' + id + '/activity' + (pageParam ? '?before=' + encodeURIComponent(pageParam) : ''), { signal }),
    getNextPageParam: page => page.next ?? undefined,
    retry: false,
  })
  const records = activity.data?.pages.flatMap(page => page.records) ?? []
  const money = (value: number) => accountMoney(value, currency)
  return <section className="mt5-terminal mt5-activity">
    <div className="panel-head"><div><h3>Broker activity</h3><p>Individual trade fills and balance operations reported by MT5.</p></div></div>
    {activity.isPending ? <p className="empty" role="status">Loading broker activity…</p>
      : activity.isError && !records.length ? <p className="empty" role="alert">{activity.error.message} <button className="quiet" onClick={() => activity.refetch()}>Retry</button></p>
      : !records.length ? <p className="empty">No broker events have been synchronized.</p>
      : <div className="table-scroll"><table><thead><tr><th>Recorded time</th><th>Event</th><th>Symbol</th><th>Price</th><th>Lots</th><th>P&L or amount</th><th>Commission</th><th>Swap</th><th>Fee</th></tr></thead><tbody>
        {records.map(item => <tr key={item.deal_ticket}>
          <td>{brokerDate(item.broker_time_msc)}</td><td>{types[item.deal_type] ?? 'Other broker event'}{item.deal_type < 2 && entries[item.entry] ? ' · ' + entries[item.entry] : ''}</td>
          <td>{item.symbol || '—'}</td><td>{item.symbol ? item.price : '—'}</td><td>{item.symbol ? item.volume : '—'}</td>
          <td>{money(item.profit)}</td><td>{money(item.commission)}</td><td>{money(item.swap)}</td><td>{money(item.fee)}</td>
        </tr>)}
      </tbody></table></div>}
    {activity.isFetchNextPageError && <p role="alert">Could not load older broker activity.</p>}
    {activity.hasNextPage && <button className="quiet" disabled={activity.isFetchingNextPage} onClick={() => activity.fetchNextPage()}>{activity.isFetchingNextPage ? 'Loading…' : 'Load older activity'}</button>}
  </section>
}
