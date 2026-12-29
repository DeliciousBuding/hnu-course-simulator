import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 30_000,
  fullyParallel: true,
  workers: 3,
  retries: 0,
  reporter: process.env.CI ? [['line'],['html',{open:'never'}]] : 'line',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    headless: true,
    trace: process.env.CI ? 'retain-on-failure' : 'off',
    launchOptions:{ executablePath:process.env.PW_LOCAL_BROWSER },
  },
  webServer: {
    command: 'node scripts/preview-site.mjs',
    url: 'http://127.0.0.1:4173/',
    reuseExistingServer: false,
    timeout: 15_000,
  },
});
