const routes = new Set(['demo', 'health'])

export default async function handler(request, response) {
  const resource = request.query.resource
  const backend = process.env.TRADELAB_API_URL
  response.setHeader('Cache-Control', 'no-store')
  if (!routes.has(resource) || request.method !== 'GET') {
    return response.status(404).json({ detail: 'Not found' })
  }
  if (!backend) return response.status(503).json({ detail: 'Demo API is unavailable' })
  try {
    const upstream = await fetch(new URL('/api/' + resource, backend), {
      signal: AbortSignal.timeout(5000),
      redirect: 'error',
    })
    if (!upstream.ok) return response.status(503).json({ detail: 'Demo API is unavailable' })
    return response.status(200).json(await upstream.json())
  } catch {
    return response.status(503).json({ detail: 'Demo API is unavailable' })
  }
}
