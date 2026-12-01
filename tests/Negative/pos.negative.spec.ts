import { test } from '@playwright/test';
import { NegativeHelper } from '../../utils/NegativeHelper';

// 🏪 POS — ნეგატიური ქეისები: არასწორი მონაცემი / Cancel → POS არ იქმნება და არ იშლება
// სესია auth.setup.ts-დან · ლოგიკა: utils/NegativeHelper.ts

test('POS — სახელის გარეშე', async ({ page }) => {
  await new NegativeHelper(page).posWithoutName();
});

test('POS — Dedicated IBAN + ტელეფონი ცარიელი', async ({ page }) => {
  await new NegativeHelper(page).posDedicatedEmpty();
});

test('POS — არასწორი ტელეფონი (123 / 13 ციფრი / ასოები)', async ({ page }) => {
  await new NegativeHelper(page).posInvalidPhone();
});

test('POS — New POS → Cancel → არ შეიქმნა', async ({ page }) => {
  await new NegativeHelper(page).posCancelCreate();
});

test('POS — Delete POS → Cancel → დარჩა', async ({ page }) => {
  await new NegativeHelper(page).posCancelDelete();
});
