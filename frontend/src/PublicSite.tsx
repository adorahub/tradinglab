import { Activity, ArrowRight, ArrowUpRight, BarChart3, LayoutDashboard, NotebookPen, Wallet } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { supabase, useAccountSession } from './mt5Accounts'
import './public-site.css'
import { ProductShowcase } from './ProductShowcase'

const candles = [32, 36, 30, 35, 40, 43, 38, 48, 55, 50, 45, 53, 58, 51, 59, 68, 65, 76, 81, 72, 78, 85, 91, 86, 93, 100]

function Brand() {
  return <a className="public-brand" href="/" aria-label="EdgeAura home"><span><Activity size={20} /></span>EdgeAura</a>
}

function Preview() {
  return <figure className="public-preview">
    <figcaption><span><Activity size={17} /> EdgeAura terminal</span><span>Sample data</span></figcaption>
    <div className="preview-content">
      <aside aria-hidden="true"><LayoutDashboard /><NotebookPen /><BarChart3 /><Wallet /></aside>
      <div className="preview-main">
        <div className="preview-heading"><div><small>PERFORMANCE OVERVIEW</small><strong>Trading activity</strong></div><span>Last 30 days</span></div>
        <div className="preview-stats"><div><small>Net P&amp;L</small><strong>+$2,480</strong></div><div><small>Win rate</small><strong>62.5%</strong></div><div><small>Closed trades</small><strong>48</strong></div></div>
        <div className="preview-chart" aria-hidden="true">{candles.map((value, index) => {
          const previous = candles[index - 1] ?? value - 4
          return <span key={index} className={value < previous ? 'down' : undefined} style={{ bottom: Math.min(value, previous) * .8 + '%', height: Math.max(Math.abs(value - previous) * .9, 2) + '%' }} />
        })}</div>
        <div className="preview-axis" aria-hidden="true"><span>Week 1</span><span>Week 2</span><span>Week 3</span><span>Week 4</span></div>
      </div>
    </div>
  </figure>
}

export function Landing({ pages }: { pages: readonly { id: string; label: string }[] }) {
  return <div className="public-site">
    <header className="public-header">
      <Brand />
      <nav aria-label="Site navigation"><a href="#features">Features</a><a href="#workspace">Workspace</a></nav>
      <div className="public-actions"><a href="/sign-in">Sign in</a><a className="public-button" href="/sign-up">Get started <ArrowUpRight size={16} /></a></div>
    </header>
    <main>
      <section className="public-hero">
        <div className="public-hero-copy">
          <p className="public-kicker"><Activity size={16} /> TRADING JOURNAL &amp; SIMULATION</p>
          <h1>Build a better<br />trading process<span>.</span></h1>
          <p>Journal your trades, see what’s driving your results, and practice your setups before the next session.</p>
          <div className="public-actions"><a className="public-button" href="/sign-up">Create an account <ArrowRight size={17} /></a><a className="public-button public-outline" href="/#overview">Open demo</a></div>
        </div>
        <Preview />
      </section>
      <ProductShowcase />
      <section className="public-section public-directory" id="workspace">
        <h2>Explore the workspace</h2>
        <nav aria-label="Workspace pages">{pages.map(page => <a key={page.id} href={'/#' + page.id}>{page.label}<ArrowUpRight size={15} /></a>)}</nav>
      </section>
    </main>
    <footer className="public-footer"><Brand /><div className="public-actions"><a href="/sign-in">Sign in</a><a href="/sign-up">Create an account</a></div></footer>
  </div>
}

export function AuthPage({ mode }: { mode: 'sign-in' | 'sign-up' | 'forgot-password' }) {
  const { session, ready } = useAccountSession()
  const registration = mode === 'sign-up'
  const reset = mode === 'forgot-password'
  const title = reset ? 'Reset your password' : registration ? 'Create your account' : 'Sign in to EdgeAura'
  const action = reset ? 'Send reset link' : registration ? 'Create account' : 'Sign in'
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>()

  useEffect(() => {
    if (ready && session) window.location.replace('/#overview')
  }, [ready, session])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || busy) return
    const form = new FormData(event.currentTarget)
    const email = String(form.get('email') ?? '').trim()
    const password = String(form.get('password') ?? '')
    const redirectTo = window.location.origin + '/'
    setBusy(true)
    setNotice(undefined)
    try {
      if (reset) {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: redirectTo + '?recovery=1' })
        if (error) throw error
        setNotice({ text: 'If an account exists for this email, you’ll receive a reset link.' })
      } else if (registration) {
        const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: redirectTo } })
        if (error) throw error
        if (!data.session) setNotice({ text: 'Check your email to confirm your account.' })
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw error
      }
    } catch {
      setNotice({ error: true, text: reset ? 'We couldn’t send a reset link. Try again.' : registration ? 'We couldn’t create your account. Check your details and try again.' : 'We couldn’t sign you in. Check your email and password and try again.' })
    } finally {
      setBusy(false)
    }
  }

  return <div className="public-site public-auth">
    <header className="public-header"><Brand /><a href="/#overview">Open demo <ArrowUpRight size={15} /></a></header>
    <main className="auth-layout">
      <section className="auth-card">
        <h1>{title}</h1>
        <p>{reset ? 'Enter the email associated with your EdgeAura account.' : registration ? 'Start journaling and reviewing your trades in EdgeAura.' : 'Access your EdgeAura workspace.'}</p>
        <form onSubmit={submit}>
          <label>Email<input name="email" type="email" autoComplete="email" placeholder="you@example.com" required /></label>
          {!reset && <label>Password<input name="password" type="password" autoComplete={registration ? 'new-password' : 'current-password'} minLength={registration ? 8 : undefined} required aria-describedby={registration ? 'password-requirements' : undefined} />{registration && <small id="password-requirements">Use at least 8 characters.</small>}</label>}
          {!reset && !registration && <a className="auth-forgot" href="/forgot-password">Forgot password?</a>}
          <button className="public-button" type="submit" disabled={!supabase || !ready || busy || !!session}>{busy ? 'Please wait…' : action} <ArrowRight size={17} /></button>
          {!supabase && <p role="status">Account access is unavailable on this instance. You can still open the demo.</p>}
          {notice && <p role={notice.error ? 'alert' : 'status'}>{notice.text}</p>}
        </form>
        <p className="auth-switch">{reset ? <a href="/sign-in">Back to sign in</a> : registration ? <>Already have an account? <a href="/sign-in">Sign in</a></> : <>New to EdgeAura? <a href="/sign-up">Create an account</a></>}</p>
      </section>
      <aside className="auth-preview"><Preview /></aside>
    </main>
  </div>
}

export function MissingPage() {
  return <div className="public-site public-auth">
    <header className="public-header"><Brand /></header>
    <main className="public-section"><h1>Page not found</h1><a className="public-button" href="/">Back to EdgeAura <ArrowRight size={17} /></a></main>
  </div>
}
