import { test } from '@playwright/test';
import { InvoiceHelper } from '../../utils/InvoiceHelper';
import { TransactionsHelper } from '../../utils/TransactionsHelper';

// 🔁 Transactions — ძებნა, სვეტები, ფილტრები. სესია auth.setup.ts-დან.
// ლოგიკა: utils/TransactionsHelper.ts · selector-ები: pages/TransactionsPage.ts

test('Transactions — ტრანზაქციის ID-ით ძებნა და Clear filters', async ({ page }) => {
  await new TransactionsHelper(page).searchByTransactionId();
});

test('Transactions — სვეტები (Edit columns): ყველას ჩართვა / ყველას გამორთვა / Reset to default', async ({ page }) => {
  await new TransactionsHelper(page).toggleColumns();
});

test('Transactions — ფილტრი Status (Success / Pending / Collected / Refunded / Partially Refunded)', async ({ page }) => {
  await new TransactionsHelper(page).checkFilters('Status');
});

test('Transactions — ფილტრი Payment Method (Card / Apple pay / Google pay / Open Banking / BNPL / Crypto / Wallet)', async ({ page }) => {
  await new TransactionsHelper(page).checkFilters('Payment Method');
});

// 🏪 ბრენჩის ტრანზაქციები: ბოლო 1 წელი + POS terminal → ყველა ტრანზაქცია ამ ბრენჩისაა
test('Transactions — ბრენჩის ტრანზაქციები (LB ბრენჩი - სტანდარტი, ბოლო 1 წელი)', async ({ page }) => {
  await new TransactionsHelper(page).filterByBranch('LB ბრენჩი - სტანდარტი');
});

// 🧾 Invoice: ტრანზაქცია → Download invoice → PDF ჩამოიტვირთა და შიგნით ამ ტრანზაქციის მონაცემებია
test('Transactions — Download invoice (PDF და მისი შინაარსი)', async ({ page }) => {
  await new InvoiceHelper(page).downloadInvoice();
});
