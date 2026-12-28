import { defineConfig, devices } from '@playwright/test';
import { APP } from './app.config.ts';

const port = 4173;

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${port}${APP.base}`,
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    // Getestet wird der echte Build, damit die strenge CSP greift.
    command: `npm run build && npx vite preview --port ${port} --strictPort`,
    url: `http://localhost:${port}${APP.base}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
