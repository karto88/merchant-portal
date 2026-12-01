import { test } from '@playwright/test';
import { PaymentLinksHelper } from '../../utils/PaymentLinksHelper';

// 🔗 Links — გადახდის ლინკის შექმნა. სესია auth.setup.ts-დან.
// ლოგიკა: utils/PaymentLinksHelper.ts · selector-ები: pages/PaymentLinksPage.ts

test('Links — მრავალჯერადი ლინკის შექმნა (Multiple use)', async ({ page }) => {
  await new PaymentLinksHelper(page).createLink({ type: 'Multiple use', amount: 0.13, branch: 'stromae T' });
});

test('Links — ერთჯერადი ლინკის შექმნა (Single use)', async ({ page }) => {
  await new PaymentLinksHelper(page).createLink({ type: 'Single use', amount: 0.13, branch: 'stromae T' });
});

// ✏️ Edit → Additional fields (Show these fields to payer) → გადახდის გვერდზე ჩანს არჩეული ველები

test('Links — Additional fields #1: Single · Invoice Number', async ({ page }) => {
  await new PaymentLinksHelper(page).createLinkWithFields('Single use', ['Invoice Number']);
});

test('Links — Additional fields #2: Multiple · Order ID', async ({ page }) => {
  await new PaymentLinksHelper(page).createLinkWithFields('Multiple use', ['Order ID']);
});

test('Links — Additional fields #3: Single · Contract ID + Customer ID', async ({ page }) => {
  await new PaymentLinksHelper(page).createLinkWithFields('Single use', ['Contract ID', 'Customer ID']);
});

test('Links — Additional fields #4: Multiple · Invoice Number + Order ID', async ({ page }) => {
  await new PaymentLinksHelper(page).createLinkWithFields('Multiple use', ['Invoice Number', 'Order ID']);
});

test('Links — Additional fields #5: Single · Order ID + Customer ID', async ({ page }) => {
  await new PaymentLinksHelper(page).createLinkWithFields('Single use', ['Order ID', 'Customer ID']);
});

test('Links — Additional fields #6: Multiple · Invoice Number + Contract ID', async ({ page }) => {
  await new PaymentLinksHelper(page).createLinkWithFields('Multiple use', ['Invoice Number', 'Contract ID']);
});

test('Links — Additional fields #7: Multiple · Order ID + Customer ID', async ({ page }) => {
  await new PaymentLinksHelper(page).createLinkWithFields('Multiple use', ['Order ID', 'Customer ID']);
});

// ✏️ Edit → თანხა + ვალუტა + Valid to (სამივე ერთად) → დეტალები / სია / გადახდის გვერდი

test('Links — Edit თანხა / ვალუტა / თარიღი #1: Single · 0.25 GEL', async ({ page }) => {
  await new PaymentLinksHelper(page).createAndEditAmount('Single use', { amount: 0.25, currency: 'GEL', validInDays: 5 });
});

test('Links — Edit თანხა / ვალუტა / თარიღი #2: Multiple · 0.27 USD', async ({ page }) => {
  await new PaymentLinksHelper(page).createAndEditAmount('Multiple use', { amount: 0.27, currency: 'USD', validInDays: 10 });
});

test('Links — Edit თანხა / ვალუტა / თარიღი #3: Single · 0.31 EUR', async ({ page }) => {
  await new PaymentLinksHelper(page).createAndEditAmount('Single use', { amount: 0.31, currency: 'EUR', validInDays: 20 });
});

// 🎛️ Filters
test('Links — ფილტრი Status (New / Processing / Paid / Active / Expired / Deactivated)', async ({ page }) => {
  await new PaymentLinksHelper(page).filterByStatus();
});

test('Links — ფილტრი Amount (1.00 და 0.50 ლარიანი ლინკები, Min / Max)', async ({ page }) => {
  await new PaymentLinksHelper(page).filterByAmount();
});

// 📊 ბარათები / 🔎 ძებნა / 🧱 სვეტები
test('Links — ბარათები Total links / Active / Collected (ახალი ლინკი +1, Deactivate → Active −1)', async ({ page }) => {
  await new PaymentLinksHelper(page).summaryCards();
});

test('Links — Search links (სახელით / Link ID-ით / არარსებული / გასუფთავება)', async ({ page }) => {
  await new PaymentLinksHelper(page).searchLinks();
});

test('Links — სვეტები (Edit columns): ყველას ჩართვა / ყველას გამორთვა / Reset to default', async ({ page }) => {
  await new PaymentLinksHelper(page).toggleColumns();
});

// 🔳 Generate QR → Download → PNG-ში QR = ლინკის მისამართი
test('Links — Generate QR და Download (QR-ში ლინკის მისამართი)', async ({ page }) => {
  await new PaymentLinksHelper(page).generateQr();
});
