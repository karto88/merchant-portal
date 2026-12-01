import { test } from '@playwright/test';
import { SendHelper } from '../../utils/SendHelper';

// 💸 Send — Pay-in ⇄ Payout (ჰაბი) სამივე ვალუტაზე. ბალანსები: Pay-in — Dashboard, Payout — Payouts.
// ლოგიკა: utils/SendHelper.ts · selector-ები: pages/DashboardPage.ts
// ⚠️ თანმიმდევრობა მნიშვნელოვანია: EUR/USD Pay-in ცარიელია → ჯერ Payout → Pay-in, მერე უკან (ჯამში ბალანსები უცვლელი რჩება)

test('Send — ჰაბიდან ქიფსში (Payout → Pay-in) - GEL', async ({ page }) => {
  await new SendHelper(page).transfer({ direction: 'PAYOUT_TO_PAYIN', currency: 'GEL', amount: 0.05 });
});

test('Send — ქიფსიდან ჰაბში (Pay-in → Payout) - GEL', async ({ page }) => {
  await new SendHelper(page).transfer({ direction: 'PAYIN_TO_PAYOUT', currency: 'GEL', amount: 0.05 });
});

test('Send — ჰაბიდან ქიფსში (Payout → Pay-in) - USD', async ({ page }) => {
  await new SendHelper(page).transfer({ direction: 'PAYOUT_TO_PAYIN', currency: 'USD', amount: 0.05 });
});

test('Send — ქიფსიდან ჰაბში (Pay-in → Payout) - USD', async ({ page }) => {
  await new SendHelper(page).transfer({ direction: 'PAYIN_TO_PAYOUT', currency: 'USD', amount: 0.05 });
});

test('Send — ჰაბიდან ქიფსში (Payout → Pay-in) - EUR', async ({ page }) => {
  await new SendHelper(page).transfer({ direction: 'PAYOUT_TO_PAYIN', currency: 'EUR', amount: 0.05 });
});

test('Send — ქიფსიდან ჰაბში (Pay-in → Payout) - EUR', async ({ page }) => {
  await new SendHelper(page).transfer({ direction: 'PAYIN_TO_PAYOUT', currency: 'EUR', amount: 0.05 });
});

// 🏦 Cash out — Pay-in-დან IBAN-ზე გატანა (Pay-in-ზე თანხა თუ არ არის, ჯერ ჰაბიდან გადმოვიტანთ)
test('Cash out ღილაკით — ქიფსიდან Default IBAN-ზე გატანა (TBC მეორე) - GEL', async ({ page }) => {
  await new SendHelper(page).cashOutToIban({ via: 'Cash out', currency: 'GEL', amount: 0.11, iban: 'TBC მეორე' });
});

test('Send ღილაკით — ქიფსიდან BOG IBAN-ზე გატანა - GEL', async ({ page }) => {
  await new SendHelper(page).cashOutToIban({ via: 'Send', currency: 'GEL', amount: 0.11, iban: 'BOG' });
});
