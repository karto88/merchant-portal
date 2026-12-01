import { test } from '@playwright/test';
import { NegativeHelper } from '../../utils/NegativeHelper';

// 💳 გადახდა — ნეგატიური ქეისები: არასწორი ბარათი / OTP → გადახდა არ სრულდება
// ლინკი: მუდმივი "autotest refund" (ახალი არ იქმნება) · ლოგიკა: utils/NegativeHelper.ts
// ⚠️ "არასწორი OTP" ერთადერთია, რომელიც SMS-ს იწვევს (ბანკი კოდს აგზავნის)

test('გადახდა — არასწორი ბარათის ნომერი → Transaction Failed', async ({ page }) => {
  await new NegativeHelper(page).payInvalidCardNumber();
});

test('გადახდა — ვადაგასული ბარათი / CVV-ის გარეშე → არ ტარდება', async ({ page }) => {
  await new NegativeHelper(page).payExpiredOrNoCvv();
});

test('გადახდა — არასწორი OTP → Code verification failed (⚠️ 1 SMS)', async ({ page }) => {
  await new NegativeHelper(page).payWrongOtp();
});
