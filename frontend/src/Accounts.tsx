/// <reference types="vite/client" />
import { useState, type FormEvent } from 'react'
import type { Session } from '@supabase/supabase-js'
import AccountConnections from './AccountConnections'
import { accountKey, supabase, useAccountSession } from './mt5Accounts'
import { useQuery, useQueryClient } from '@tanstack/react-query'

type Mode = 'login' | 'register' | 'reset' | 'password'
type Profile = { display_name: string; timezone: string; base_currency: string }

function AccountWorkspace({ session }: { session: Session }) {
  const client = useQueryClient()
  const userId = session.user.id
  const profileKey = ['profile', userId]
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const profile = useQuery({
    queryKey: profileKey,
    queryFn: async () => {
      const { data, error } = await supabase!.from('profiles').select('display_name,timezone,base_currency').maybeSingle<Profile>()
      if (error) throw error
      return data
    },
  })
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const formData = new FormData(form)
    setSaving(true)
    setMessage('')
    try {
      const result = await supabase!.from('profiles').upsert({ ...Object.fromEntries(formData), user_id: userId })
      if (result.error) throw result.error
      await client.invalidateQueries({ queryKey: profileKey })
      setMessage('Profile saved.')
    } catch {
      setMessage('Could not save your changes.')
    } finally {
      setSaving(false)
    }
  }

  async function logout() {
    const result = await supabase!.auth.signOut()
    if (result.error) {
      setMessage('Could not sign out. Try again.')
      return
    }
    client.removeQueries({ queryKey: profileKey })
    client.removeQueries({ queryKey: accountKey(userId) })
    client.removeQueries({ queryKey: ['mt5-journal', userId] })
    client.removeQueries({ queryKey: ['mt5-levels', userId] })
  }

  return <div className="mt5-workspace">
    <AccountConnections session={session} />
    <section className="panel">
      <div className="panel-head"><div><h2>Private profile</h2><p>{session.user.email}</p></div><button className="quiet" onClick={logout}>Sign out</button></div>
      {profile.isPending ? <div className="empty" role="status">Loading profile…</div> : profile.isError
        ? <div className="empty" role="alert">The profile could not be loaded. <button className="quiet" onClick={() => profile.refetch()}>Retry</button></div>
        : <form className="account-form" onSubmit={save}>
          <label>Display name<input name="display_name" maxLength={80} defaultValue={profile.data?.display_name ?? ''} /></label>
          <label>Timezone<select name="timezone" defaultValue={profile.data?.timezone ?? 'Africa/Lagos'}>{['Africa/Lagos','UTC','Europe/London','America/New_York','Asia/Tokyo'].map(zone => <option key={zone}>{zone}</option>)}</select></label>
          <label>Base currency<input name="base_currency" pattern="[A-Z]{3}" maxLength={3} required defaultValue={profile.data?.base_currency ?? 'USD'} /></label>
          <button className="quiet" disabled={saving}>Save profile</button>
        </form>}
    </section>
    {message && <p role="status">{message}</p>}
  </div>
}

const connectionOptions = [
  ['MetaTrader 5', 'Hosted investor login', 'Account number, MT5 server, and read-only investor password. Requires an HTTPS deployment with a Windows worker.'],
  ['MetaTrader 5', 'Terminal pairing', 'Generate a pairing token and use it in the read-only connector on an MT5 desktop terminal.'],
  ['cTrader', 'Unavailable', 'Requires read-only approval through cTrader.'],
  ['Other platforms', 'Unavailable', 'Each platform needs its own supported broker connection.'],
] as const

function ConnectionOptions() {
  return <section className="panel">
    <div className="panel-head"><div><h2>Account connection options</h2><p>Read-only access to orders, trades, balances and broker costs.</p></div></div>
    <div className="account-platform-options">{connectionOptions.map(([platform, method, description]) =>
      <article key={method + platform}>
        <h3>{platform}</h3>
        <strong>{method}</strong>
        <p>{description}</p>
      </article>)}</div>
  </section>
}

export default function Accounts() {
  const { session, ready, recovery, setRecovery } = useAccountSession()
  const [view, setMode] = useState<Mode>('login')
  const mode = recovery ? 'password' : view
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase) return
    const input = new FormData(event.currentTarget)
    const email = String(input.get('email') ?? '')
    const password = String(input.get('password') ?? '')
    const redirectTo = window.location.origin + window.location.pathname
    setBusy(true)
    setMessage('')
    try {
      if (mode === 'register') {
        const result = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: redirectTo } })
        if (result.error) throw result.error
        setMessage('Check your email to confirm your account.')
      } else if (mode === 'reset') {
        const result = await supabase.auth.resetPasswordForEmail(email, { redirectTo: redirectTo + '?recovery=1' })
        if (result.error) throw result.error
        setMessage('If an account exists for this address, you’ll receive a reset link.')
      } else if (mode === 'password') {
        const result = await supabase.auth.updateUser({ password })
        if (result.error) throw result.error
        setRecovery(false)
        setMode('login')
      } else {
        const result = await supabase.auth.signInWithPassword({ email, password })
        if (result.error) throw result.error
      }
    } catch {
      setMessage('The request could not be completed. Check your information and try again.')
    } finally {
      setBusy(false)
    }
  }

  if (!ready) return <section className="panel empty" role="status">Checking your EdgeAura session…</section>
  if (!supabase) return <div className="mt5-workspace">
    <ConnectionOptions />
    <section className="panel mt5-unconfigured">
      <div className="panel-head"><div><h2>Account setup required</h2><p>EdgeAura sign-in is unavailable on this instance because Supabase has not been configured.</p></div></div>
      <div className="empty">
        <details><summary>Show local setup requirements</summary><ol>
          <li>Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> in <code>frontend/.env.local</code>, then restart Vite.</li>
          <li>Apply the database migrations. Configure the backend with the database URL and the matching Supabase project settings.</li>
          <li>Reload Trading Accounts, sign in to EdgeAura, and click <strong>Connect Account</strong>.</li>
        </ol></details>
      </div>
    </section>
  </div>
  if (session && mode !== 'password') return <AccountWorkspace key={session.user.id} session={session} />
  return <div className="mt5-workspace">
    {mode !== 'password' && <ConnectionOptions />}
    <section className="panel account-workspace">
      <div className="panel-head"><div><h2>{mode === 'login' ? 'Sign in' : mode === 'register' ? 'Create an account' : mode === 'reset' ? 'Reset password' : 'Set a new password'}</h2><p>Use your EdgeAura account to manage private broker connections.</p></div></div>
      <form key={mode} className="account-form" onSubmit={submit}>
        {mode !== 'password' && <label>Email<input type="email" name="email" required autoComplete="email" /></label>}
        {mode !== 'reset' && <label>Password<input type="password" name="password" required minLength={mode === 'login' ? undefined : 8} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} /></label>}
        <button className="quiet" disabled={busy}>{mode === 'login' ? 'Sign in' : mode === 'register' ? 'Register' : mode === 'reset' ? 'Send reset link' : 'Update password'}</button>
        {message && <p role="status">{message}</p>}
        {mode !== 'password' && <div className="account-actions">{(['login','register','reset'] as const).filter(option => option !== mode).map(option =>
          <button type="button" key={option} className="quiet" onClick={() => { setMode(option); setMessage('') }}>{({ login: 'Sign in', register: 'Register', reset: 'Forgot password?' })[option]}</button>
        )}</div>}
      </form>
    </section>
  </div>
}
