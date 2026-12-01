import { test } from '@playwright/test';
import { NegativeHelper } from '../../utils/NegativeHelper';

// 🔁 Transactions / 📤 Payouts — ნეგატიური ქეისები
// სესია auth.setup.ts-დან · ლოგიკა: utils/NegativeHelper.ts

test('Transactions / Payouts — არარსებული ტექსტით ძებნა → No transactions', async ({ page }) => {
  await new NegativeHelper(page).searchNotFound();
});
