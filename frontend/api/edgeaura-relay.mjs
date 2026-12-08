const publicReads = new Set(['/api/demo', '/api/health', '/api/accounts/connector-source'])
const accountRoutes = /^\/api\/accounts(?:\/(?:platforms|hosted-mt5|[\da-f-]{36}(?:\/(?:hosted-reconnect|pair|sync|rotate|disconnect|journal|position-updates|activity))?))?$/i
const connectorRoute = '/api/connector/deals'
const productionSite = 'edgeauraa.vercel.app'
const productionApi = 'https://edgeaura-api.vercel.app'

export default async function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store')
  const incoming = new URL(request.url, 'https://edgeaura.invalid')
  const rewritten = request.query?.__edgeaura_path ?? incoming.searchParams.get('__edgeaura_path')
  const isRelay = incoming.pathname === '/api/edgeaura-relay'
  const path = (isRelay && typeof rewritten === 'string' ? '/api/' + rewritten : incoming.pathname).replace(/\/$/, '')
  incoming.searchParams.delete('__edgeaura_path')
  const method = request.method
  const publicRead = method === 'GET' && publicReads.has(path)
  const accountRequest = accountRoutes.test(path) && ['GET', 'POST', 'PATCH'].includes(method)
  const connectorRequest = path === connectorRoute && method === 'POST'
  if (!publicRead && !accountRequest && !connectorRequest) {
    return response.status(404).json({ detail: 'Not found' })
  }

  const unavailable = { detail: 'The EdgeAura API is not configured or is temporarily unavailable.' }
  let target
  try {
    const isEdgeAuraProduction = (request.headers.host === productionSite ||
      (process.env.VERCEL_ENV === 'production' && process.env.VERCEL_PROJECT_PRODUCTION_URL === productionSite))
    const backend = new URL(isEdgeAuraProduction ? productionApi : process.env.TRADELAB_API_URL)
    if (backend.protocol !== 'https:' || backend.username || backend.password) {
      return response.status(503).json(unavailable)
    }
    target = new URL(path + incoming.search, backend.origin)
    if (target.host === request.headers.host) return response.status(503).json(unavailable)
  } catch {
    return response.status(503).json(unavailable)
  }

  const headers = new Headers()
  if (!publicRead && request.headers.authorization) {
    headers.set('Authorization', request.headers.authorization)
  }
  let body
  try {
    if (method !== 'GET' && request.body != null) {
      const input = request.body
      body = typeof input === 'string' || Buffer.isBuffer(input) ? input : JSON.stringify(input)
      if (Buffer.byteLength(body) > 256 * 1024) {
        return response.status(413).json({ detail: 'Request is too large.' })
      }
      headers.set('Content-Type', request.headers['content-type'] || 'application/json')
    }
    const upstream = await fetch(target, { method, headers, body, redirect: 'error', signal: AbortSignal.timeout(12000) })
    for (const name of ['content-type', 'content-disposition']) {
      const value = upstream.headers.get(name)
      if (value) response.setHeader(name, value)
    }
    return response.status(upstream.status).send(Buffer.from(await upstream.arrayBuffer()))
  } catch {
    return response.status(503).json(unavailable)
  }
}
