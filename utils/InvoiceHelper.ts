import { expect, Page } from '@playwright/test';
import fs from 'fs';
import { TransactionsPage } from '../pages/TransactionsPage';
import { pause } from './pause';

const FILTER_API = /\/api\/v1\/generic-transaction\/filter/;

/**
 * 🧾 Invoice — ტრანზაქციის Download invoice (PDF) და მისი შინაარსი
 *   ტესტი: tests/transactions.spec.ts · selector-ები: pages/TransactionsPage.ts
 *
 *   ბარათით გადახდა სიიდან → დეტალები → Download invoice → PDF
 *   PDF-ში: Transaction ID · თანხა (რაც მყიდველმა გადაიხადა = თანხა + მისი საკომისიო) · თარიღი · Successful · მიმღები
 *   refund-იანზე — "Refund information"
 */
export class InvoiceHelper {
  private t: TransactionsPage;

  constructor(private page: Page) {
    this.t = new TransactionsPage(page);
  }

  /** Transactions გვერდი + სიის პასუხი (ტრანზაქციები API-დან) */
  private async open() {
    const [res] = await Promise.all([this.page.waitForResponse(r => FILTER_API.test(r.url())), this.t.open()]);
    await expect(this.t.txRows().first()).toBeVisible();
    return (await res.json()).value.transactionsPage as { totalElements: number; content: any[] };
  }

  async downloadInvoice() {
    const { t, page } = this;
    const list = await this.open();
    const tx = list.content.find(x => x.operationType === 'TOP_UP' && x.paymentMethod === 'STANDARD');
    expect(tx, 'სიის პირველ გვერდზე ბარათით გადახდა (TOP_UP · Card)').toBeTruthy();

    // ტრანზაქციაზე დაკლიკება → დეტალები → Download invoice
    await t.txRows().nth(list.content.indexOf(tx)).click();
    await expect(page).toHaveURL(new RegExp(`tx=${tx.id}`));
    await expect(t.drawerInvoiceBtn()).toBeVisible();
    await pause(page); // 👀

    // headed Chrome-ში PDF ზოგჯერ ტაბში იხსნება და "download" არ ხდება → ბაიტებს მაშინ თვითონ ვიღებთ
    const download = page.waitForEvent('download', { timeout: 10_000 }).catch(() => null);
    const [invoiceRes] = await Promise.all([
      page.waitForResponse(r => r.url().includes('/api/invoice/pdf')),
      t.drawerInvoiceBtn().click(),
    ]);
    expect(invoiceRes.status()).toBe(200);
    expect(invoiceRes.headers()['content-type']).toContain('application/pdf');
    const fileName = invoiceRes.headers()['content-disposition']?.match(/filename="([^"]+)"/)?.[1] ?? '';
    expect(fileName, 'ფაილის სახელი').toMatch(/^invoice-.+\.pdf$/);

    // ბაიტები: ჩამოტვირთული ფაილიდან, ან იგივე მოთხოვნა ხელახლა, იგივე ავტორიზაციით
    const dl = await download;
    const pdf: Buffer = dl
      ? fs.readFileSync(await dl.path())
      : await (await page.request.get(invoiceRes.url(), {
          headers: Object.fromEntries(Object.entries(await invoiceRes.request().allHeaders()).filter(([k]) => !k.startsWith(':'))), // HTTP/2 ფსევდო-header-ები გარეშე
        })).body();
    console.log(`📥 ${dl ? `ჩამოიტვირთა: ${dl.suggestedFilename()}` : 'ბრაუზერმა PDF ტაბში გახსნა (download-ის გარეშე)'}`);
    expect(pdf.subarray(0, 4).toString(), 'ფაილი PDF-ია').toBe('%PDF');

    // PDF → ტექსტი
    const { PDFParse } = require('pdf-parse');
    const text: string = (await new PDFParse({ data: pdf }).getText()).text.replace(/\s+/g, ' ');

    // შინაარსი = ტრანზაქციის მონაცემები
    const paid = (Math.round((tx.initialAmount + (tx.senderCommissionAmount || 0)) * 100) / 100).toFixed(2);
    const [date, time] = tx.transactionDate.split('T');
    const pdfDate = `${date.split('-').reverse().join('.')} ${time.slice(0, 5)}`;
    for (const expected of [
      'Payment information',
      `Transaction ID ${tx.id}`,
      `Transaction amount ${paid} ${tx.currencyCode}`,
      `Transaction date/time ${pdfDate}`,
      'Status Successful',
      `Recipient name ${tx.recipientInfo}`,
    ]) expect(text, `PDF-ში უნდა ეწეროს: "${expected}"`).toContain(expected);
    if (tx.refundedAmount > 0) expect(text, 'refund-იან ტრანზაქციაზე').toContain('Refund information');

    console.log(`🧾 Invoice: ${fileName} (${Math.round(pdf.length / 1024)} KB) → tx ${tx.id} · ${paid} ${tx.currencyCode} · ${pdfDate} · ${tx.recipientInfo} ✅`);
    await pause(page); // 👀
  }
}
