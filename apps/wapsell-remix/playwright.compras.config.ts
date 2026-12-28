import { defineConfig, devices } from '@playwright/test';

/**
 * SSD-PROC-001 §37.3 step 8: the purchase flow end to end, against a panel and an API that the CI
 * job starts on its own database (`.github/workflows/e2e-compras.yml`). Nothing here starts a
 * server or touches a shared one. On a phone and on a desktop, in Chromium.
 */
const executablePath = process.env.E2E_CHROME_PATH || undefined;

export default defineConfig({
  testDir: './tests/e2e-compras',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 90_000,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report-compras' }]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3400',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: executablePath ? { executablePath } : {},
  },
  projects: [
    // A phone 360 px wide, like the Android the Owner uses, and a desktop.
    { name: 'telefono', use: { ...devices['Pixel 7'], viewport: { width: 360, height: 780 }, browserName: 'chromium' } },
    { name: 'escritorio', use: { ...devices['Desktop Chrome'] } },
  ],
});
