import { defineConfig, loadEnv } from 'vite'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const proxy = { '/api': env.TRADELAB_API_URL || 'http://127.0.0.1:8010' }
  return { plugins: [tailwindcss(), {
    name: 'tradelab-offline-shell',
    apply: 'build',
    generateBundle(_, bundle) {
      const files = ['/index.html', '/manifest.webmanifest', '/tradelab-192.png', '/tradelab-512.png',
        ...Object.keys(bundle).filter(file => file.startsWith('assets/')).map(file => '/' + file)]
      const template = readFileSync(new URL('./service-worker.js', import.meta.url), 'utf8')
      const cache = 'tradelab-shell-' + createHash('sha256').update(files.join() + template).digest('hex').slice(0, 12)
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: template
        .replace('__TRADELAB_FILES__', JSON.stringify(files))
        .replace('__TRADELAB_CACHE__', JSON.stringify(cache)) })
    },
  }], server: { port: 3000, proxy }, preview: { port: 3000, proxy } }
})
