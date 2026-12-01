import { defineConfig } from '@playwright/test';
import dotenv from 'dotenv';

dotenv.config();

/**
 * Merchant portal (dev.portal.keepz.me) — UI ტესტები
 *   🔐 setup project: ერთხელ შესვლა (tests/auth.setup.ts) → სესია playwright/.auth/merchant.json
 *   🖥️ chromium project: ყველა ტესტი ამ სესიით იწყება (storageState) — ხელახლა შესვლის გარეშე
 */
export default defineConfig({
  testDir: './tests',
  timeout: 120000,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report', open: 'never' }], // ლოკალური, დეტალური (trace / screenshot) — git-ში არ მიდის
    ['./scripts/summary-reporter.js', { outputDir: 'docs/report' }], // 📊 GitHub Pages: ბოლო გაშვება + ისტორია (ბოლო 10) → auto push
  ],
  use: {
    actionTimeout: 15000,
    navigationTimeout: 30000,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'setup', testMatch: /auth\.setup\.ts/, use: { headless: false } }, // headed — reCAPTCHA ხელით
    {
      name: 'chromium',
      dependencies: ['setup'],
      use: {
        storageState: 'playwright/.auth/merchant.json',
        viewport: null,
        launchOptions: { args: ['--start-maximized'], slowMo: Number(process.env.SLOWMO || 0) }, // SLOWMO=800 → ყოველი მოქმედება ნელა (თვალით სანახავად)
      },
    },
  ],
});
