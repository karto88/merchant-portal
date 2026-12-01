import { test } from '@playwright/test';
import { NegativeHelper } from '../../utils/NegativeHelper';

// 💸 Send / Cash out / Add money — ნეგატიური ქეისები: არასწორი თანხა → თანხა არ გადადის
// სესია auth.setup.ts-დან · ლოგიკა: utils/NegativeHelper.ts

test('Send — ცარიელი თანხა / ბალანსზე მეტი', async ({ page }) => {
  await new NegativeHelper(page).sendInvalidAmount();
});

test('Cash out — ბალანსზე მეტი', async ({ page }) => {
  await new NegativeHelper(page).cashOutOverBalance();
});

test('Add money — ცარიელი / 0', async ({ page }) => {
  await new NegativeHelper(page).addMoneyInvalidAmount();
});

test('Send — თანხა 0 / 0.001', async ({ page }) => {
  await new NegativeHelper(page).sendZeroAmount();
});

test('Cash out — ცარიელი / 0', async ({ page }) => {
  await new NegativeHelper(page).cashOutEmptyOrZero();
});
