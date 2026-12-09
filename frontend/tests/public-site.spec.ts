import { expect, test } from '@playwright/test'

test('landing links to workspace, registration, sign-in and password reset', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Your Trading Journal and Trade Tracker' })).toBeVisible()
  await page.getByRole('link', { name: 'Explore features' }).click()
  await expect(page.getByRole('heading', { name: 'Build a better trading process.' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Workspace pages' }).getByRole('link')).toHaveCount(12)

  await page.getByRole('link', { name: 'Get started' }).click()
  await expect(page).toHaveURL(/\/sign-up$/)
  await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible()
  await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('autocomplete', 'new-password')
  await page.reload()
  await page.getByRole('link', { name: 'Sign in', exact: true }).click()
  await expect(page).toHaveURL(/\/sign-in$/)
  await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('autocomplete', 'current-password')
  await page.getByRole('link', { name: 'Forgot password?' }).click()
  await expect(page).toHaveURL(/\/forgot-password$/)
  await expect(page.getByRole('heading', { name: 'Reset your password' })).toBeVisible()
  await expect(page.getByLabel('Email')).toBeVisible()

  await page.getByRole('link', { name: 'Open demo' }).click()
  await expect(page).toHaveURL(/\/#overview$/)
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible()
  await page.getByRole('link', { name: 'EdgeAura home' }).click()
  await expect(page.getByRole('heading', { name: 'Your Trading Journal and Trade Tracker' })).toBeVisible()
})

test('all six product tabs show their own previews on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#features')
  const panel = page.getByRole('tabpanel')
  const tabs = page.getByRole('tab')
  await expect(tabs).toHaveCount(6)
  await expect(tabs.first()).toHaveAttribute('aria-selected', 'true')

  for (const name of ['Backtesting', 'Trade Replay', 'AI Insights', 'Spaces', 'Prop Firm Sync', 'Automated Journal']) {
    const tab = page.getByRole('tab', { name, exact: true })
    await tab.click()
    await expect(tab).toHaveAttribute('aria-selected', 'true')
    await expect(panel.getByText('EdgeAura / ' + name, { exact: true })).toBeVisible()
  }

  await tabs.first().press('End')
  await expect(tabs.last()).toBeFocused()
  await expect(panel.getByRole('link')).toHaveAttribute('href', '/#accounts')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
})
test('landing menu exposes desktop links and collapses on mobile', async ({ page }) => {
  await page.goto('/')
  const nav = page.getByRole('navigation', { name: 'Site navigation' })
  await expect(nav.getByRole('link', { name: 'Log In' })).toHaveAttribute('href', '/sign-in')
  await expect(nav.getByRole('link', { name: 'Get Started' })).toHaveAttribute('href', '/sign-up')
  await nav.getByText('Products', { exact: true }).click()
  await expect(nav.getByRole('link', { name: 'Trading Journal' })).toBeVisible()
  await nav.getByText('Resources', { exact: true }).click()
  await expect(nav.getByRole('link', { name: 'Trading Journal' })).toBeHidden()
  await page.keyboard.press('Escape')
  await expect(nav.getByRole('link', { name: 'Workspace guide' })).toBeHidden()

  await page.setViewportSize({ width: 390, height: 844 })
  await expect(nav).toBeHidden()
  await page.getByRole('button', { name: 'Open menu' }).click()
  await expect(nav).toBeVisible()
  await nav.getByRole('link', { name: 'Pricing' }).click()
  await expect(page).toHaveURL(/#pricing$/)
  await expect(page.getByRole('heading', { name: 'Pricing' })).toBeVisible()
  await expect(nav).toBeHidden()
})

