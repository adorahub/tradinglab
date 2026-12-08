import { useEffect, useState } from 'react'
import { createClient, type Session } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
export const supabase = url && key ? createClient(url, key, {
  auth: { autoRefreshToken: true, persistSession: true, detectSessionInUrl: true, flowType: 'pkce' },
}) : null

export function useAccountSession() {
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(!supabase)
  const [recovery, setRecovery] = useState(false)
  useEffect(() => {
    const subscription = supabase?.auth.onAuthStateChange((event, current) => {
      setSession(current)
      setReady(true)
      if (event === 'PASSWORD_RECOVERY') setRecovery(true)
      if (event === 'SIGNED_OUT') setRecovery(false)
    }).data.subscription
    return () => subscription?.unsubscribe()
  }, [])
  return { session, ready, recovery, setRecovery }
}

export async function accountApi<T>(session: Session, path = '', options?: RequestInit): Promise<T> {
  const headers = new Headers(options?.headers)
  headers.set('Authorization', 'Bearer ' + session.access_token)
  if (options?.body) headers.set('Content-Type', 'application/json')
  const response = await fetch('/api/accounts' + path, { ...options, headers, cache: 'no-store' })
  if (!response.ok) {
    const payload = await response.json().catch(() => null)
    throw new Error(typeof payload?.detail === 'string' ? payload.detail : 'Account request failed.')
  }
  return response.json() as Promise<T>
}

export type AccountCategory = 'personal' | 'demo' | 'challenge' | 'funded'
export const categories: Record<AccountCategory, string> = {
  personal: 'Personal', demo: 'Demo', challenge: 'Prop firm challenge', funded: 'Funded',
}
export const orderTypes: Record<number, string> = {
  0: 'Market buy', 1: 'Market sell', 2: 'Buy limit', 3: 'Sell limit',
  4: 'Buy stop', 5: 'Sell stop', 6: 'Buy stop limit', 7: 'Sell stop limit', 8: 'Close by',
}
export type Position = { ticket: string; identifier: string; symbol: string; kind: number; volume: number; opened_msc: number; entry_price: number; current_price: number; stop_loss: number | null; take_profit: number | null; profit: number; swap: number }
export type PendingOrder = { ticket: string; symbol: string; kind: number; volume: number; placed_msc: number; price: number; stop_limit_price: number | null; stop_loss: number | null; take_profit: number | null }
export type MT5Account = {
  id: string; label: string; category: AccountCategory; broker: string; currency: string
  broker_login: string | null; broker_server: string | null; revoked_at: string | null
  last_seen_at: string | null; snapshot_at: string | null; last_history_at: string | null
  status: 'awaiting' | 'unpaired' | 'connected' | 'synchronizing' | 'disconnected' | 'error'
  requested: number | null; acknowledged: number | null; received: number | null; total: number | null
  hosted?: boolean; commission?: number | null; swap?: number | null; fee?: number | null
  history_from: number | null; realized: number | null; error: string | null
  snapshot: { balance: number; equity: number; floating: number; positions: Position[]; orders: PendingOrder[]; positions_complete: boolean; orders_complete: boolean } | null
}
export type Pairing = { id: string; token: string; endpoint: string }
export type PositionUpdate = { position_id: string; observed_at: string; before_levels: { stop_loss: number | null; take_profit: number | null }; after_levels: { stop_loss: number | null; take_profit: number | null } }
export const accountKey = (user: string) => ['mt5-accounts', user]

export function accountMoney(value: number | null | undefined, currency: string) {
  if (value == null) return 'Unknown'
  return new Intl.NumberFormat('en', { style: 'currency', currency }).format(value)
}
export const dateLabel = (value: string | null | undefined) => value ? new Date(value).toLocaleString() : 'Unknown'
export const brokerDate = (value: number | null | undefined) => value ? new Date(value).toISOString().slice(0, 19).replace('T', ' ') : 'Unknown'
