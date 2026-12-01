import { test } from '@playwright/test';
import { NegativeHelper } from '../../utils/NegativeHelper';

// ↩️ Refund / 🔄 Auto cash out — ნეგატიური ქეისები (გადახდის გარეშე, არსებულ ტრანზაქციებზე)
// სესია auth.setup.ts-დან · ლოგიკა: utils/NegativeHelper.ts

test('Refund — 0 / Max-ზე მეტი → არ ბრუნდება; სრულად დაბრუნებულზე Refund არ ჩანს', async ({ page }) => {
  await new NegativeHelper(page).refundInvalidAmount();
});

test('Auto cash out — შეცვლა → Cancel → არ შეინახა', async ({ page }) => {
  await new NegativeHelper(page).autoCashOutCancel();
});
