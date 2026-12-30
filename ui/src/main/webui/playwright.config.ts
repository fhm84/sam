/**
 * End-to-end runs against the local dev stack. For now the user guide's walks through the
 * app, one per page of the guide, which also take its screenshots (`npm run guide:screenshots`).
 * Not part of `npm test` or CI: it needs Postgres, Pocket ID, the server and the UI running; see
 * docs/user-guide/README.md.
 */
import { defineConfig } from '@playwright/test';

const lang = process.env['GUIDE_LANG'] ?? 'de';

export default defineConfig({
  testDir: 'e2e',
  outputDir: '../../../target/e2e-results',
  globalSetup: './e2e/global-setup.ts',
  globalTeardown: './e2e/global-teardown.ts',
  // One dev database, whose example data every walk creates afresh: no parallel runs
  workers: 1,
  fullyParallel: false,
  timeout: 180_000,
  expect: { timeout: 30_000 },
  reporter: [['list']],
  use: {
    // A click on something that never shows up names it, instead of using up the test's time
    actionTimeout: 20_000,
    baseURL: process.env['SAM_APP_URL'] ?? 'http://localhost:4200',
    // The installed Chrome; set PLAYWRIGHT_CHANNEL=chromium after `npx playwright install chromium`
    channel: process.env['PLAYWRIGHT_CHANNEL'] ?? 'chrome',
    locale: lang === 'de' ? 'de-DE' : 'en-US',
    // A phone, as most members will use it; the other guides' walks set a desktop screen
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    trace: 'retain-on-failure',
  },
});
