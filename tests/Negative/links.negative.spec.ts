import { test } from '@playwright/test';
import { NegativeHelper } from '../../utils/NegativeHelper';

// 🔗 Links — ნეგატიური ქეისები: არასწორი მონაცემი → შეცდომა ჩანს, ლინკი არ იქმნება / არ იცვლება
// სესია auth.setup.ts-დან · ლოგიკა: utils/NegativeHelper.ts

test('Links — ცარიელი ფორმა → 4 სავალდებულო ველი', async ({ page }) => {
  await new NegativeHelper(page).linkEmptyForm();
});

test('Links — არასწორი თანხა (0 / -5 / abc / 0.001 / 1000000)', async ({ page }) => {
  await new NegativeHelper(page).linkInvalidAmount();
});

test('Links — Valid to წარსულში', async ({ page }) => {
  await new NegativeHelper(page).linkPastDate();
});

test('Links — Additional field მნიშვნელობის გარეშე', async ({ page }) => {
  await new NegativeHelper(page).linkFieldWithoutValue();
});

test('Links — გამორთულ ლინკზე გადახდა → 409 / "Link is expired"', async ({ page }) => {
  await new NegativeHelper(page).payDeactivatedLink();
});

test('Links — ფილტრი Amount: Min > Max → ცარიელი', async ({ page }) => {
  await new NegativeHelper(page).linkFilterMinGreaterThanMax();
});

test('Links — Edit: ცარიელი სახელი / 0 / წარსული თარიღი', async ({ page }) => {
  await new NegativeHelper(page).linkEditInvalid();
});
