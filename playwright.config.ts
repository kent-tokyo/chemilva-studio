import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  // The long flows take two to three times as long in WebKit on a CI runner.
  timeout: process.env.CROSS ? 90_000 : 30_000,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'retain-on-failure',
    // Each test starts clean; only the PWA tests install the service worker, which fetches the whole build.
    serviceWorkers: 'block',
  },
  // Firefox and WebKit run the main flows only, with CROSS=1 (CI does this in its own job).
  projects: process.env.CROSS
    ? (['Desktop Firefox', 'Desktop Safari'] as const).map((device) => ({
        name: devices[device].defaultBrowserType,
        use: { ...devices[device] },
        testMatch: /(studio|search|formulations|fields|trade)\.spec\.ts/,
      }))
    : [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run build && npm run preview',
    url: 'http://localhost:4173',
    reuseExistingServer: false,
  },
})
