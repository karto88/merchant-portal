import { test } from '@playwright/test';
import { PayoutsHelper } from '../../utils/PayoutsHelper';

// 📤 Payouts — ტრანზაქციები და ფილტრები. სესია auth.setup.ts-დან.
// ლოგიკა: utils/PayoutsHelper.ts · selector-ები: pages/DashboardPage.ts (PayoutsPage)

test('Payouts — ტრანზაქციის ID-ით ძებნა და Clear filters', async ({ page }) => {
  await new PayoutsHelper(page).searchByTransactionId();
});

// 🎛️ Filters — თითო ჯგუფის ღილაკები სათითაოდ: წამოსული ტრანზაქციები მართლა ამ ფილტრისაა + ჯამი = ყველა
test('Payouts — ფილტრი Direction (Incoming / Outgoing)', async ({ page }) => {
  await new PayoutsHelper(page).checkFilters('Direction');
});

test('Payouts — ფილტრი Type (Internal / External / Balance top-up / Pay-in balance top-up)', async ({ page }) => {
  await new PayoutsHelper(page).checkFilters('Type');
});

test('Payouts — ფილტრი Currency (GEL / USD / EUR / GBP)', async ({ page }) => {
  await new PayoutsHelper(page).checkFilters('Currency');
});
