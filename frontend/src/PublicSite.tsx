import { Activity, ArrowRight, ArrowUpRight, BarChart3, Eye, EyeOff, LayoutDashboard, LockKeyhole, Mail, NotebookPen, Sparkles, UserRound, Wallet } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { supabase, useAccountSession } from './mt5Accounts'
import './public-site.css'
import { ProductShowcase } from './ProductShowcase'
import AuthBrandPanel from './AuthBrandPanel'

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
  const [showPassword, setShowPassword] = useState(false)
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>()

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
        const fullName = String(form.get('fullName') ?? '').trim()
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: redirectTo, data: { full_name: fullName } },
        })
        if (error) throw error
        if (data.session) window.location.replace('/#overview')
        else setNotice({ text: 'Check your email to confirm your account.' })
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw error
        window.location.replace('/#overview')
      }
    } catch {
      setNotice({ error: true, text: reset ? 'We couldn’t send a reset link. Try again.' : registration ? 'We couldn’t create your account. Check your details and try again.' : 'We couldn’t sign you in. Check your email and password and try again.' })
    } finally {
      setBusy(false)
    }
  }

  const fieldClass = 'h-[54px] w-full rounded-xl border border-[var(--brand-border)] bg-white pl-12 pr-4 text-sm outline-none focus:border-[#77727f] focus:ring-4 focus:ring-[#77727f]/10'
  const iconClass = 'pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#77727f]'
  const labelClass = 'mb-2 block text-xs font-semibold text-[#55525b]'

  return <main className="flex min-h-screen w-full max-w-none items-center justify-center bg-[var(--brand-backdrop)] p-3 font-sans text-[var(--brand-ink)] [color-scheme:light] sm:p-6 lg:p-10">
    <div className="grid w-full max-w-[1440px] grid-cols-1 overflow-hidden rounded-[32px] bg-[var(--brand-canvas)] shadow-[0_25px_80px_rgba(0,0,0,0.09)] lg:min-h-[850px] lg:grid-cols-2">
      <AuthBrandPanel />
      <section className="flex min-w-0 flex-col justify-between bg-[#fafafa] px-6 py-8 sm:px-12 sm:py-12 xl:px-20">
        <div className="flex flex-wrap items-center justify-between gap-3 lg:justify-end">
          <a href="/" className="flex items-center gap-3 text-xl font-bold tracking-tight lg:hidden">
            <span className="grid size-10 place-items-center rounded-xl bg-[var(--brand-ink)] text-white"><Sparkles size={21} aria-hidden="true" /></span>
            EdgeAura
          </a>
          <a className="flex items-center gap-1 text-xs font-semibold hover:underline" href="/#overview">Open demo <ArrowUpRight size={15} aria-hidden="true" /></a>
        </div>
        <div className="mx-auto my-auto w-full max-w-[430px] py-12">
          <div className="mb-9">
            <span className="mb-6 grid size-12 place-items-center rounded-2xl bg-[#efedf1]">
              {registration ? <Sparkles size={22} aria-hidden="true" /> : <LockKeyhole size={22} aria-hidden="true" />}
            </span>
            <h1 className="text-[32px] font-bold tracking-tight sm:text-[38px]">{title}</h1>
            <p className="mt-2 text-sm text-[var(--brand-muted)]">{reset ? 'Enter the email associated with your EdgeAura account.' : registration ? 'Start journaling and reviewing your trades in EdgeAura.' : 'Access your EdgeAura workspace.'}</p>
          </div>
          {!reset && <nav aria-label="Account access" className="mb-8 grid grid-cols-2 rounded-2xl bg-[#efedf1] p-1.5">
            <a href="/sign-in" aria-current={registration ? undefined : 'page'} className="rounded-xl py-3 text-center text-sm font-semibold text-[#55525b] aria-[current=page]:bg-white aria-[current=page]:text-[var(--brand-ink)] aria-[current=page]:shadow-sm">Sign in</a>
            <a href="/sign-up" aria-current={registration ? 'page' : undefined} className="rounded-xl py-3 text-center text-sm font-semibold text-[#55525b] aria-[current=page]:bg-white aria-[current=page]:text-[var(--brand-ink)] aria-[current=page]:shadow-sm">Sign up</a>
          </nav>}
          {session && <p className="mb-5 text-sm text-[var(--brand-muted)]">
            You’re already signed in. <a href="/#overview" className="font-semibold underline">Return to your workspace</a>
          </p>}
          <form className="space-y-5" onSubmit={submit}>
            {registration && <div>
              <label className={labelClass} htmlFor="auth-full-name">Full name</label>
              <div className="relative">
                <UserRound className={iconClass} size={17} aria-hidden="true" />
                <input className={fieldClass} id="auth-full-name" name="fullName" autoComplete="name" placeholder="Enter your full name" required />
              </div>
            </div>}
            <div>
              <label className={labelClass} htmlFor="auth-email">Email address</label>
              <div className="relative">
                <Mail className={iconClass} size={17} aria-hidden="true" />
                <input className={fieldClass} id="auth-email" name="email" type="email" autoComplete="email" placeholder="you@example.com" required />
              </div>
            </div>
            {!reset && <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-[#55525b]" htmlFor="auth-password">Password</label>
                {!registration && <a className="text-xs font-semibold text-[var(--brand-muted)] hover:underline" href="/forgot-password">Forgot password?</a>}
              </div>
              <div className="relative">
                <LockKeyhole className={iconClass} size={17} aria-hidden="true" />
                <input className={fieldClass + ' !pr-12'} id="auth-password" name="password" type={showPassword ? 'text' : 'password'} placeholder="Enter your password" autoComplete={registration ? 'new-password' : 'current-password'} minLength={registration ? 8 : undefined} required aria-describedby={registration ? 'password-requirements' : undefined} />
                <button type="button" className="absolute right-1 top-1/2 grid size-10 -translate-y-1/2 cursor-pointer place-items-center rounded-lg text-[var(--brand-muted)] hover:text-black" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword(!showPassword)}>
                  {showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                </button>
              </div>
              {registration && <p id="password-requirements" className="mt-2 text-xs text-[var(--brand-muted)]">Use at least 8 characters.</p>}
            </div>}
            <button className="group flex h-[55px] w-full items-center justify-center gap-3 rounded-xl bg-[var(--brand-action)] text-sm font-semibold text-white transition-colors hover:bg-[var(--brand-hover)] disabled:cursor-not-allowed disabled:opacity-60" type="submit" disabled={!supabase || !ready || busy}>
              {busy ? 'Please wait…' : action} <ArrowRight size={17} className="motion-safe:transition-transform group-enabled:group-hover:translate-x-1" aria-hidden="true" />
            </button>
            {!supabase && <p className="text-sm text-[var(--brand-muted)]" role="status">Account access is unavailable on this instance. You can still open the demo.</p>}
            {notice && <p className={notice.error ? 'text-sm text-red-800' : 'text-sm text-[#55525b]'} role={notice.error ? 'alert' : 'status'}>{notice.text}</p>}
          </form>
          {reset && <a className="mt-8 block text-center text-sm font-semibold hover:underline" href="/sign-in">Back to sign in</a>}
        </div>
        <p className="text-xs text-[var(--brand-muted)] lg:hidden">© 2026 EdgeAura. All rights reserved.</p>
      </section>
    </div>
  </main>
}

export function MissingPage() {
  return <div className="public-site public-auth">
    <header className="public-header"><Brand /></header>
    <main className="public-section"><h1>Page not found</h1><a className="public-button" href="/">Back to EdgeAura <ArrowRight size={17} /></a></main>
  </div>
}
