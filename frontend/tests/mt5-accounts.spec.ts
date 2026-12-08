import { expect, test } from '@playwright/test'

test('MT5 wizard pairs, syncs, renames and revokes an account using a signed-in fixture', async ({ page }) => {
  test.skip(!process.env.EDGEAURA_ACCOUNTS_BROWSER_FIXTURE, 'Requires Vite with the isolated Supabase-shaped browser fixture configuration')
  const user = { id: '14d7637a-ad39-4092-86a3-185da4586893', email: 'fixture@example.invalid', aud: 'authenticated' }
  const id = '454edead-3e97-4f77-a3b8-504d33d29df4'
  const access = 'fixture-access'
  const token = 'a'.repeat(43)
  const calls: string[] = []
  let hostedAvailable = false
  let account: Record<string, unknown> | null = null
  await page.addInitScript(({ user, access }) => {
    localStorage.setItem('sb-edgeauratest-auth-token', JSON.stringify({
      access_token: access, refresh_token: 'fixture-refresh', expires_at: Math.floor(Date.now() / 1000) + 3600,
      expires_in: 3600, token_type: 'bearer', user,
    }))
  }, { user, access })
  await page.route('https://edgeauratest.supabase.co/**', async route => {
    const pathname = new URL(route.request().url()).pathname
    if (pathname === '/auth/v1/user') await route.fulfill({ json: user })
    else await route.fulfill({ json: null })
  })
  await page.route('**/api/accounts**', async route => {
    const req = route.request()
    const path = new URL(req.url()).pathname
    expect(req.headers().authorization).toBe('Bearer ' + access)
    calls.push(req.method() + ' ' + path)
    if (req.method() === 'POST' && path === '/api/accounts') {
      const body = req.postDataJSON()
      expect(body.broker_login).toBe('42')
      expect(body.category).toBe('demo')
      expect(body.password).toBeUndefined()
      account = { ...body, id, status: 'awaiting', requested: 1, acknowledged: null }
      await route.fulfill({ status: 201, json: { id, token, endpoint: 'https://edgeaura.test/api/connector/deals' } })
    } else if (path === '/api/accounts/platforms') {
      await route.fulfill({ json: { mt5_hosted: hostedAvailable } })
    } else if (req.method() === 'POST' && path === '/api/accounts/hosted-mt5') {
      const { investor_password, ...metadata } = req.postDataJSON()
      expect(investor_password).toBe('demo-investor-fixture')
      expect(metadata.broker).toBe('Exness')
      account = { ...metadata, id, hosted: true, status: 'awaiting', requested: 1, acknowledged: null }
      await route.fulfill({ status: 201, json: { id } })
    } else if (req.method() === 'GET' && path === '/api/accounts') {
      await route.fulfill({ json: account ? [account] : [] })
    } else if (req.method() === 'PATCH') {
      account = { ...account, label: req.postDataJSON().label }
      await route.fulfill({ json: { label: account.label } })
    } else if (path.endsWith('/sync')) {
      account = { ...account, status: 'synchronizing', requested: 2 }
      await route.fulfill({ json: { ok: true } })
    } else if (path.endsWith('/disconnect')) {
      account = { ...account, status: 'disconnected', revoked_at: '2026-12-08T09:00:00Z' }
      await route.fulfill({ json: { ok: true } })
    } else {
      await route.fulfill({ status: 404, json: { detail: 'Fixture route not found' } })
    }
  })
  await page.goto('/#accounts')
  await expect(page.getByRole('heading', { name: 'No accounts connected' })).toBeVisible()
  await page.getByRole('button', { name: 'Connect Account' }).click()
  const dialog = page.getByRole('dialog', { name: 'MetaTrader 5 account setup' })
  await dialog.getByLabel('Platform').selectOption('ctrader')
  await expect(dialog.getByText('This integration is unavailable.', { exact: false })).toBeVisible()
  await dialog.getByLabel('Platform').selectOption('mt5-hosted')
  await expect(dialog.getByText('Hosted MT5 is unavailable on this instance.', { exact: false })).toBeVisible()
  await expect(dialog.getByLabel('MT5 investor password')).toHaveCount(0)
  await dialog.getByLabel('Platform').selectOption('mt5')
  await dialog.getByLabel('Nickname').fill('Audit demo')
  await dialog.getByLabel('Broker', { exact: true }).fill('Fixture Broker')
  await dialog.getByLabel('MT5 account number').fill('42')
  await dialog.getByLabel('Exact MT5 server').fill('Demo-MT5')
  await dialog.getByRole('button', { name: 'Generate connector token' }).click()
  await expect(dialog.getByRole('heading', { name: 'Install and verify your connector' })).toBeVisible()
  await expect(dialog.getByLabel('Connector token')).toHaveValue(token)
  await expect(dialog.getByRole('status')).toContainText('Awaiting terminal')
  await expect(dialog.getByRole('link', { name: 'Download EdgeAuraMonitor.mq5' })).toHaveAttribute('download', '')
  await dialog.getByRole('button', { name: 'Close account setup' }).click()
  await expect(page.getByRole('heading', { name: 'Audit demo' })).toBeVisible()
  await expect(page.getByText('Unknown', { exact: true }).first()).toBeVisible()
  expect(await page.evaluate(value => JSON.stringify(localStorage).includes(value), token)).toBe(false)

  await page.getByRole('button', { name: 'Sync history' }).click()
  await expect(page.getByText('History sync requested.', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Rename', exact: true }).click()
  await dialog.getByLabel('Nickname').fill('Renamed demo')
  await dialog.getByRole('button', { name: 'Save nickname' }).click()
  await expect(page.getByRole('heading', { name: 'Renamed demo' })).toBeVisible()
  await page.getByRole('button', { name: 'Disconnect', exact: true }).click()
  await dialog.getByRole('button', { name: 'Revoke and disconnect' }).click()
  await expect(page.getByRole('button', { name: 'Reconnect' })).toBeVisible()
  expect(calls).toContain('POST /api/accounts/' + id + '/disconnect')

  hostedAvailable = true
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await page.getByRole('button', { name: 'Connect Account' }).click()
  await expect(dialog.getByLabel('Platform')).toHaveValue('mt5-hosted')
  await dialog.getByLabel('Provider type').selectOption('Prop firm')
  await dialog.getByLabel('Search providers').fill('Topstep')
  await dialog.getByLabel('Provider', { exact: true }).selectOption('Topstep')
  await expect(dialog.getByLabel('MT5 investor password')).toHaveCount(0)
  await dialog.getByLabel('Provider type').selectOption('Broker')
  await dialog.getByLabel('Search providers').fill('exn')
  await dialog.getByLabel('Provider', { exact: true }).selectOption('Exness')
  await dialog.getByLabel('Nickname').fill('Exness demo')
  await dialog.getByLabel('MT5 account number').fill('42')
  await dialog.getByLabel('Exact MT5 server').fill('Exness-MT5')
  await dialog.getByLabel('MT5 investor password').fill('demo-investor-fixture')
  await dialog.getByRole('button', { name: 'Show investor password' }).click()
  await expect(dialog.getByLabel('MT5 investor password')).toHaveAttribute('type', 'text')
  await dialog.getByRole('button', { name: 'Hide investor password' }).click()
  await dialog.getByRole('button', { name: 'Connect Account', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Exness demo' })).toBeVisible()
  await expect(page.getByText('Waiting for EdgeAura to verify your read-only login.')).toBeVisible()
})
