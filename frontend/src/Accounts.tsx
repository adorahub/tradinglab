/// <reference types="vite/client" />
import { useEffect, useState, type FormEvent } from 'react'
import { createClient, type Session } from '@supabase/supabase-js'
import { useQuery, useQueryClient } from '@tanstack/react-query'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
const supabase = url && key ? createClient(url, key, {
  auth: { autoRefreshToken: true, persistSession: true, detectSessionInUrl: true, flowType: 'pkce' },
}) : null
type Mode = 'login' | 'register' | 'reset' | 'password'
type Profile = { display_name: string; timezone: string; base_currency: string }

function AccountWorkspace({ session }: { session: Session }) {
  const client = useQueryClient()
  const userId = session.user.id
  const profileKey = ['profile', userId]
  const accountsKey = ['accounts', userId]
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
  const accounts = useQuery({
    queryKey: accountsKey,
    queryFn: async () => {
      const { data, error } = await supabase!.from('trading_accounts').select('id,label,broker,currency').order('created_at')
      if (error) throw error
      return data
    },
  })

  async function save(event: FormEvent<HTMLFormElement>, kind: 'profile' | 'account') {
    event.preventDefault()
    const form = event.currentTarget
    const formData = new FormData(form)
    setSaving(true)
    setMessage('')
    try {
      const result = kind === 'profile'
        ? await supabase!.from('profiles').upsert({ ...Object.fromEntries(formData), user_id: userId })
        : await supabase!.from('trading_accounts').insert(Object.fromEntries(formData))
      if (result.error) throw result.error
      if (kind === 'account') form.reset()
      await client.invalidateQueries({ queryKey: kind === 'profile' ? profileKey : accountsKey })
      setMessage(kind === 'profile' ? 'Profile saved.' : 'Account added.')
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
    client.removeQueries({ queryKey: accountsKey })
  }

  return <div className="analysis-grid account-workspace">
    <section className="panel">
      <div className="panel-head"><div><h2>Private profile</h2><p>{session.user.email}</p></div><button className="quiet" onClick={logout}>Sign out</button></div>
      {profile.isPending ? <div className="empty" role="status">Loading profile…</div> : profile.isError
        ? <div className="empty" role="alert">The profile could not be loaded. <button className="quiet" onClick={() => profile.refetch()}>Retry</button></div>
        : <form className="account-form" onSubmit={e => save(e, 'profile')}>
          <label>Display name<input name="display_name" maxLength={80} defaultValue={profile.data?.display_name ?? ''} /></label>
          <label>Timezone<select name="timezone" defaultValue={profile.data?.timezone ?? 'Africa/Lagos'}>{['Africa/Lagos','UTC','Europe/London','America/New_York','Asia/Tokyo'].map(zone => <option key={zone}>{zone}</option>)}</select></label>
          <label>Base currency<input name="base_currency" pattern="[A-Z]{3}" maxLength={3} required defaultValue={profile.data?.base_currency ?? 'USD'} /></label>
          <button className="quiet" disabled={saving}>Save profile</button>
        </form>}
    </section>
    <section className="panel">
      <div className="panel-head"><div><h2>Account registry</h2><p>Broker synchronization is unavailable.</p></div></div>
      {accounts.isPending ? <div className="empty" role="status">Loading accounts…</div>
        : accounts.isError ? <div className="empty" role="alert">Accounts could not be loaded. <button className="quiet" onClick={() => accounts.refetch()}>Retry</button></div>
        : accounts.data?.length ? <ul className="registered-accounts">{accounts.data.map(account => <li key={account.id}>{account.label} <small>{account.broker} · {account.currency} · {account.id}</small></li>)}</ul>
        : <div className="empty">No private accounts registered.</div>}
      <form className="account-form" onSubmit={e => save(e, 'account')}>
        <label>Account label<input name="label" required maxLength={80} /></label>
        <label>Broker<input name="broker" required maxLength={120} /></label>
        <label>Account currency<input name="currency" required maxLength={3} pattern="[A-Z]{3}" defaultValue="USD" /></label>
        <button className="quiet" disabled={saving}>Add account</button>
      </form>
    </section>
    {message && <p role="status">{message}</p>}
  </div>
}

export default function Accounts() {
  const [session, setSession] = useState<Session | null>(null)
  const [initializing, setInitializing] = useState(Boolean(supabase))
  const [mode, setMode] = useState<Mode>('login')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!supabase) return
    const { data } = supabase.auth.onAuthStateChange((event, current) => {
      setSession(current)
      setInitializing(false)
      if (event === 'PASSWORD_RECOVERY') setMode('password')
    })
    return () => data.subscription.unsubscribe()
  }, [])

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

  if (!supabase || initializing) return <section className="panel account-workspace"><div className="panel-head"><h2>Private accounts</h2></div><div className="empty">{initializing ? 'Checking session…' : 'Supabase setup is required to enable private accounts.'}</div></section>
  if (session && mode !== 'password') return <AccountWorkspace key={session.user.id} session={session} />
  return <section className="panel account-workspace">
    <div className="panel-head"><div><h2>{mode === 'login' ? 'Sign in' : mode === 'register' ? 'Create an account' : mode === 'reset' ? 'Reset password' : 'Set a new password'}</h2><p>Private account access</p></div></div>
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
}
