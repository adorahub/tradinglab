import { ArrowUpRight, ChartNoAxesCombined, CirclePlay, NotebookPen, Sparkles, Users, Wallet } from 'lucide-react'
import { useState, type KeyboardEvent } from 'react'
import './product-showcase.css'

const products = [
  { id: 'journal', name: 'Automated Journal', icon: NotebookPen, color: '#5745bd', tint: '#ece7ff', title: 'Make every fill worth reviewing.', description: 'Bring your trade history into one workspace and find the executions you want to study.', details: ['Connected MT5 trade history', 'Instrument and session filters', 'Trade-by-trade results'], link: ['Open the journal', '/#journal'] },
  { id: 'backtesting', name: 'Backtesting', icon: ChartNoAxesCombined, color: '#006da4', tint: '#dcefff', title: 'Put your setup through a practice session.', description: 'Use historical candles to test how you would enter, manage, and exit a position.', details: ['Historical candle datasets', 'Simulated orders and fills', 'Session results'], link: ['Open Backtesting Studio', '/#studio'] },
  { id: 'replay', name: 'Trade Replay', icon: CirclePlay, color: '#9a3aa5', tint: '#f9e2fb', title: 'See how the trade unfolded.', description: 'Advance through historical price action one candle at a time and revisit your decisions in sequence.', details: ['Bar-by-bar playback', 'Adjustable replay speed', 'Simulated entries and exits'], link: ['Open the replay workspace', '/#studio'] },
  { id: 'insights', name: 'AI Insights', icon: Sparkles, color: '#a2480d', tint: '#ffebd9', title: 'Turn trading patterns into review questions.', description: 'This concept shows how a session summary could highlight which instruments or times of day deserve a closer look.', details: ['Sample session summary', 'Example review prompt', 'Instrument and session comparisons in Analytics'], link: ['Open Performance Analytics', '/#analytics'] },
  { id: 'spaces', name: 'Spaces', icon: Users, color: '#087569', tint: '#ddf5ee', title: 'Review the session together.', description: 'A concept for a shared review room where trading groups could compare setups and discuss difficult executions.', details: ['Example group discussion', 'Sample trade review notes', 'Weekly Review available in the workspace'], link: ['Open Weekly Review', '/#review'] },
  { id: 'prop', name: 'Prop Firm Sync', icon: Wallet, color: '#a83e61', tint: '#fbe6ed', title: 'Keep challenge and funded accounts in view.', description: 'Organize supported MT5 connections by account type and review their trading activity from one place.', details: ['Challenge and funded account categories', 'MT5 terminal connections', 'Account activity and positions'], link: ['Open Trading Accounts', '/#accounts'] },
] as const

type ProductId = (typeof products)[number]['id']

const previewTrades = [
  ['09:31', 'EURUSD', 'Long', '+$218'],
  ['10:04', 'NAS100', 'Short', '+$346'],
  ['10:42', 'GBPUSD', 'Long', '−$92'],
  ['11:18', 'EURUSD', 'Short', '+$126'],
]
const prices = [27, 38, 35, 41, 36, 29, 42, 47, 40, 53, 46, 58, 61, 54, 68, 78, 74, 87, 82, 91]

function ProductPreview({ id }: { id: ProductId }) {
  const chart = id === 'replay' || id === 'backtesting'
  return <figure className="product-preview">
    <figcaption><span>EdgeAura / {products.find(product => product.id === id)?.name}</span><small>{id === 'insights' || id === 'spaces' ? 'Concept preview' : 'Sample data'}</small></figcaption>
    {id === 'journal' && <table>
      <thead><tr><th>Time</th><th>Instrument</th><th>Side</th><th>Net P&amp;L</th></tr></thead>
      <tbody>{previewTrades.map(([time, instrument, side, pnl]) => <tr key={time}><td>{time}</td><td><strong>{instrument}</strong></td><td>{side}</td><td className={pnl.startsWith('+') ? 'preview-gain' : 'preview-loss'}>{pnl}</td></tr>)}</tbody>
    </table>}
    {chart && <>
      <div className="product-preview-summary"><div><small>{id === 'replay' ? 'Replay session' : 'Simulated net P&L'}</small><strong>{id === 'replay' ? 'EURUSD · 5 min' : '+$1,240'}</strong></div><span>{id === 'replay' ? 'Bar 14 / 20' : '18 simulated trades'}</span></div>
      <div className={'product-chart ' + id} aria-hidden="true">{prices.map((value, index) => <i key={index} style={{ height: value + '%', opacity: id === 'replay' && index >= 14 ? .25 : 1 }} />)}</div>
      <div className="product-preview-summary"><span>09:30</span><span>10:00</span><span>10:30</span><span>11:00</span></div>
    </>}
    {id === 'insights' && <div className="product-preview-stack">
      <div><small>SESSION SUMMARY</small><strong>The first hour led this sample session</strong><p>Four of the six winning trades opened before 10:30.</p></div>
      <div><small>REVIEW QUESTION</small><strong>What changed in the later entries?</strong><p>Compare entry timing and position size with the morning trades.</p></div>
    </div>}
    {id === 'spaces' && <div className="product-preview-stack">
      <div><small>OPENING SESSION ROOM</small><strong>Friday execution review</strong><p>Discuss opening-range setups with your group.</p></div>
      <div><small>MAYA · TRADE REVIEW</small><strong>EURUSD pullback</strong><p>I waited for the retest before entering. How would you have managed the second push?</p></div>
    </div>}
    {id === 'prop' && <div className="product-preview-stack">
      <div><small>MT5 · CHALLENGE ACCOUNT</small><strong>Evaluation account</strong><p>Connection active · 2 open positions</p></div>
      <div><small>MT5 · FUNDED ACCOUNT</small><strong>Funded account</strong><p>Connection active · 6 closed trades this week</p></div>
    </div>}
  </figure>
}

export function ProductShowcase() {
  const [selected, setSelected] = useState(0)
  const product = products[selected]

  function handleKeys(event: KeyboardEvent<HTMLButtonElement>) {
    const next = ({ ArrowRight: (selected + 1) % products.length, ArrowLeft: (selected + products.length - 1) % products.length, Home: 0, End: products.length - 1 } as Record<string, number>)[event.key]
    if (next === undefined) return
    event.preventDefault()
    setSelected(next)
    document.getElementById('product-tab-' + products[next].id)?.focus()
  }

  return <section className="public-section product-showcase" id="features" aria-labelledby="product-heading">
    <header className="product-heading">
      <h2 id="product-heading">Six tools for your <span>trading workflow</span></h2>
      <p>Explore how EdgeAura brings trade review, practice, and account tracking together.</p>
    </header>
    <div className="product-tabs" role="tablist" aria-label="EdgeAura tools">
      {products.map(({ id, name, icon: Icon, color, tint }, index) => <button key={id} type="button" id={'product-tab-' + id} role="tab" aria-selected={selected === index} aria-controls="product-panel" tabIndex={selected === index ? 0 : -1} style={{ '--product-color': color, '--product-tint': tint } as React.CSSProperties} onClick={() => setSelected(index)} onKeyDown={handleKeys}>
        <span><Icon size={19} aria-hidden="true" /></span>{name}
      </button>)}
    </div>
    <div className="product-panel" id="product-panel" role="tabpanel" aria-labelledby={'product-tab-' + product.id} tabIndex={0} style={{ '--product-color': product.color, '--product-tint': product.tint } as React.CSSProperties}>
      <div className="product-panel-content" key={product.id}>
        <div className="product-copy">
          <h3>{product.title}</h3>
          <p>{product.description}</p>
          <ul>{product.details.map(detail => <li key={detail}>{detail}</li>)}</ul>
          <a href={product.link[1]}>{product.link[0]} <ArrowUpRight size={16} /></a>
        </div>
        <ProductPreview id={product.id} />
      </div>
    </div>
  </section>
}
