import { test } from '@playwright/test';
import { RefundHelper } from '../../utils/RefundHelper';

// ↩️ Refund — ლინკი → 2 გადახდა ბარათით → Partial refund + Full refund → სტატუსები და ბალანსი. სესია auth.setup.ts-დან.
// ლოგიკა: utils/RefundHelper.ts · selector-ები: pages/PaymentLinksPage.ts, pages/TransactionsPage.ts

test('Refund — Partial (0.05) და Full refund, ლინკით 2 გადახდის შემდეგ', async ({ page }) => {
  test.setTimeout(480_000);
  await new RefundHelper(page).partialAndFullRefund({ amount: 0.13, partial: 0.05, card: 'TBC', branch: 'stromae T' });
});
