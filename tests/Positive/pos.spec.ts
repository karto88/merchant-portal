import { test } from '@playwright/test';
import { PosHelper } from '../../utils/PosHelper';

// 🏪 POS (საბ-ბრენჩები). სესია auth.setup.ts-დან.
// ლოგიკა: utils/PosHelper.ts · selector-ები: pages/PosPage.ts

test('POS — შექმნა (სახელი + მისამართი), დეტალები და წაშლა', async ({ page }) => {
  await new PosHelper(page).createAndDelete();
});

// 🏪💳 POS ყველა ველით (Dedicated IBAN + ტელეფონი) → გადახდა ამ POS-ზე → ტრანზაქცია POS-ზე / IBAN-ზე → წაშლა
test('POS — შექმნა (Dedicated IBAN + ტელეფონი), გადახდა POS-ზე და წაშლა', async ({ page }) => {
  test.setTimeout(300_000);
  await new PosHelper(page).createPayAndDelete({ iban: 'GE95TB7197445064300003', amount: 0.13, card: 'TBC' });
});

// 🔳 რამდენიმე POS მონიშნული → Download QR (ZIP) → თითო QR სწორ POS-ზე → ჩამოტვირთული ZIP-ის წაშლა
test('POS — 3 POS-ის მონიშვნა, Download QR (ZIP) და ჩამოტვირთულის წაშლა', async ({ page }) => {
  await new PosHelper(page).downloadSelectedQrs(3);
});
