import type { Candle } from './replay'

export type Dataset = {
  id: string; symbol: string; name: string; provider: string; asset_class: string; interval: number
  contract_size: number | null; lot_step: number | null; quote_currency: string | null
  candle_count: number; earliest: number | null; latest: number | null; parquet_bytes: number; unobserved_buckets: number | null
}
export type Product = {
  id: string; symbol: string; name: string; exchange: string; provider: string; asset_class: string
  quote_currency: string; timeframes: number[]; tick_size: string | null; lot_step: string | null
}
export type MarketPage = { dataset: Dataset; candles: Candle[]; has_before: boolean; has_after: boolean }
export type Job = {
  id: string; dataset: string; status: string; start_time: number; end_time: number; cursor: number; error: string | null
}

export async function marketFetch<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch('/api/market' + path, options)
  if (response.ok) return response.json()
  const error = await response.json().catch(() => null)
  throw new Error(typeof error?.detail === 'string' ? error.detail : 'Market data request failed.')
}

export const datasetQuery = {
  queryKey: ['market-datasets'],
  queryFn: ({ signal }: { signal: AbortSignal }) => marketFetch<Dataset[]>('/datasets', { signal }),
  retry: false,
}

export const candleRange = (id: string, params = '', signal?: AbortSignal) =>
  marketFetch<MarketPage>('/datasets/' + encodeURIComponent(id) + '/candles' + params, { signal })

export const utcDate = (seconds: number) => new Date(seconds * 1000).toISOString().slice(0, 10)
export const intervalLabel = (seconds: number) => seconds % 86400 === 0 ? seconds / 86400 + 'd' : seconds % 3600 === 0 ? seconds / 3600 + 'h' : seconds % 60 === 0 ? seconds / 60 + 'm' : seconds + 's'

export type QuoteState = {
  supported: boolean; enabled: boolean; status: 'historical' | 'connecting' | 'polled' | 'stale' | 'disconnected'
  last_success?: number | null; quote_at?: number | null; price?: number | null
  session: string; forming?: Candle | null; error?: string | null
}
