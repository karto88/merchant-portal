import { test } from '@playwright/test';
import { DashboardHelper } from '../../utils/DashboardHelper';
import { AutoCashOutHelper } from '../../utils/AutoCashOutHelper';

// 🏠 Dashboard — Add money: ბარათით შევსება → dashboard-ზე ბალანსი დაჯდა. სესია auth.setup.ts-დან.
// ლოგიკა: utils/DashboardHelper.ts · selector-ები: pages/DashboardPage.ts

test('Add money — TBC ბარათით შევსება, ბალანსი დაჯდა - GEL', async ({ page }) => {
  test.setTimeout(240_000);
  await new DashboardHelper(page).addMoneyAndPay({ amount: 0.13, currency: 'GEL', card: 'TBC' });
});

// 🔄 Auto cash out — ჩართულზე: Daily → Weekly → Monthly (თითო: Save → refresh → დაიმახსოვრა) → Instant → ბოლოს სვიჩის გამორთვა
test('Auto cash out — განრიგის შეცვლა (Daily / Weekly / Monthly / Instant) და ბოლოს გამორთვა', async ({ page }) => {
  await new AutoCashOutHelper(page).changeScheduleAndRestore();
});

// 🔀 Auto cash out სვიჩი — ჩართვა (სტანდარტული ფლოუ) → გამორთვა (ბალანსის ფლოუ), თითო: Save → refresh → დაიმახსოვრა
test('Auto cash out — სვიჩი: ჩართვა (სტანდარტული ფლოუ) და გამორთვა (ბალანსის ფლოუ)', async ({ page }) => {
  await new AutoCashOutHelper(page).toggleFlowAndRestore();
});

// 📅 Getting paid — 7 days → 30 days → 90 days → Custom (ერთ სესიაში, მხოლოდ დაკლიკება + პერიოდი გადაირთო)
test('Getting paid — პერიოდები: 7 / 30 / 90 days და Custom', async ({ page }) => {
  await new DashboardHelper(page).clickPeriods();
});
