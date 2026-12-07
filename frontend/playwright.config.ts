import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  use: {
    baseURL: process.env.TRADELAB_TEST_URL || 'http://localhost:3000',
    launchOptions: { executablePath: process.env.TRADELAB_TEST_BROWSER },
  },
})
