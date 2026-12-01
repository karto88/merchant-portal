import { expect, Page } from '@playwright/test';
import { CardBank, CardPaymentPage, DashboardPage } from '../pages/DashboardPage';
import { PaymentLinksPage, payPageUrl } from '../pages/PaymentLinksPage';
import { TransactionsPage } from '../pages/TransactionsPage';
import { GmailHelper } from './GmailHelper';
import { pause } from './pause';
import { PaymentLinksHelper } from './PaymentLinksHelper';

/**
 * ↩️ Refund — Partial + Full
 *   ტესტები: tests/refund.spec.ts · selector-ები: pages/PaymentLinksPage.ts, pages/TransactionsPage.ts
 *
 *   1. Links → New payment link (Multiple use) → Create link → Copy link
 *   2. ლინკზე 2 გადახდა ბარათით (OTP — Gmail)
 *   3. 1-ლი გადახდა → Partial refund · 4. მე-2 გადახდა → Full refund — თითოზე:
 *      5 წმ ლოდინი → ბალანსი refund-მდე → Refund → refund-ის სტატუსი Success (ვიცდით, სანამ შეიცვლება)
 *      → ტრანზაქციის სტატუსი (Partially Refunded / Refunded) → ბალანსს დააკლდა დაბრუნებული თანხა
 *      (full = თანხა + მყიდველის საკომისიო — ის მთლიანად უბრუნდება)
 */
export class RefundHelper {
  private links: PaymentLinksPage;
  private t: TransactionsPage;
  private d: DashboardPage;

  constructor(private page: Page) {
    this.links = new PaymentLinksPage(page);
    this.t = new TransactionsPage(page);
    this.d = new DashboardPage(page);
  }

  /** 1️⃣ ლინკის შექმნა → { url (კოპირებული), productId, receiverId } */
  private async createLink(name: string, amount: number, branch: string) {
    const { links, page } = this;
    await links.open();
    await links.newLinkBtn().click();
    await expect(page).toHaveURL(/\/payment-links\/create/);
    await links.type('Multiple use').check();
    await links.name().fill(name);
    await links.branch().click();
    await links.option(branch).click();
    await links.amount().fill(String(amount));
    await links.fee().click();
    await links.option('Customer pays it').click();
    await pause(page); // 👀

    const [res] = await Promise.all([page.waitForResponse(r => r.url().includes('/merchant/product/advanced') && r.request().method() === 'POST'), links.createBtn().click()]);
    expect(res.status()).toBe(200);
    const apiUrl: string = (await res.json()).value;
    const { ownerId: receiverId } = res.request().postDataJSON();
    await expect(links.createdPopup()).toBeVisible();
    await links.okBtn().click();

    // სიაში ახალი ლინკი → Copy link → clipboard
    await page.reload({ waitUntil: 'commit' }); // ჯერ ნავიგაცია → მერე სიის პასუხი (ძველი პასუხი არ აგვერიოს)
    const list = await page.waitForResponse(r => r.url().includes('/merchant/product/filter'));
    const listJson = (await list.json()).value;
    const product = (listJson.content ?? listJson).find((p: any) => p.name === name);
    expect(product, `ლინკი "${name}" სიაში`).toBeTruthy();
    await expect(links.row(name)).toContainText(`${amount.toFixed(2)} GEL`);
    await expect(links.row(name)).toContainText('Multiple');
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await links.copyBtn(name).click();
    await expect(links.row(name).getByRole('status')).toHaveText('Copied');
    const readClipboard = () => page.evaluate(() => (globalThis as any).navigator.clipboard.readText() as Promise<string>);
    await expect.poll(readClipboard, { message: 'კოპირებული ლინკი = API-ს ლინკი' }).toBe(apiUrl);
    const url = await readClipboard();
    console.log(`🔗 ლინკი "${name}" შეიქმნა (ID ${product.qrCode}): ${url}`);
    await pause(page); // 👀
    return { url, productId: product.id as string, receiverId: receiverId as string };
  }

  /** 2️⃣ ლინკის გახსნა ახალ ტაბში → Bank card → ბარათი → OTP → წარმატება → genericId */
  async payByLink(link: { url: string; productId: string; receiverId: string }, card: CardBank, n: number) {
    const gmail = new GmailHelper(process.env.GMAIL_USER!, process.env.GMAIL_APP_PASSWORD!);
    await gmail.deleteOldOTPEmails();
    let pay = await this.page.context().newPage();
    // კოპირებული მოკლე ლინკი; თუ ვერ გაიხსნა (dev-ზე tiny.dev → tinyurl.com ზოგჯერ არ იხსნება) → პირდაპირი მისამართი ახალ ტაბში
    const opened = await pay.goto(link.url).then(() => /web\.appdev\.keepz\.me\/pay/.test(pay.url())).catch(() => false);
    if (opened) {
      console.log(`🌐 გადახდა #${n}: ლინკი გაიხსნა → ${new URL(pay.url()).host}`);
    } else {
      console.log(`⚠️ გადახდა #${n}: მოკლე ლინკი ვერ გაიხსნა → გადახდის გვერდი პირდაპირ (productId)`);
      await pay.close();
      pay = await this.page.context().newPage();
      await pay.goto(payPageUrl(link.receiverId, link.productId));
    }
    const cp = new CardPaymentPage(pay);
    await cp.chooseBankCard();
    await cp.payWithCard(card, gmail);
    await pay.waitForURL(/web\.appdev\.keepz\.me\/(success|standard-pending|payment-failed)|status=FAIL/, { timeout: 90_000 });
    const result = new URL(pay.url());
    expect(pay.url(), `გადახდა #${n} ჩავარდა: statusCode ${result.searchParams.get('statusCode')}`).not.toMatch(/payment-failed|status=FAIL/);
    const genericId = result.searchParams.get('genericId')!;
    console.log(`💳 გადახდა #${n}: ${result.searchParams.get('amount')} ${result.searchParams.get('currency')} (${card}) ✅`);
    await pay.close();
    await this.page.bringToFront();
    return genericId;
  }

  /** Transactions-ის სიიდან ტრანზაქცია uuid-ით (ვიცდით, სანამ გამოჩნდება) */
  async findTx(uuid: string) {
    let tx: any;
    await expect(async () => {
      const [res] = await Promise.all([this.page.waitForResponse(r => /generic-transaction\/filter/.test(r.url())), this.t.open()]);
      tx = (await res.json()).value.transactionsPage.content.find((x: any) => x.uuid === uuid);
      expect(tx, `ტრანზაქცია ${uuid} სიაში`).toBeTruthy();
    }).toPass({ timeout: 60_000, intervals: [3_000] });
    return tx;
  }

  /** Pay-in ბალანსი Dashboard-იდან */
  private async payInBalance(cur: string) {
    await this.d.open();
    return this.d.rowAmount(cur as any);
  }

  /** ტრანზაქციის დეტალები + refund-ების სია API-დან ([{ refundAmount, refundStatus, ... }]) */
  private async openTxRefunds(id: number) {
    const [res] = await Promise.all([
      this.page.waitForResponse(async r =>
        r.request().method() === 'GET' && new RegExp(`/${id}(\\?|$)`).test(r.url()) && (await r.text().catch(() => '')).includes('refundStatus')),
      this.t.openTx(id),
    ]);
    return (await res.json()).value as { refundAmount: string; refundStatus: string; refundDate: string }[];
  }

  /**
   * ↩️ Refund ერთ ტრანზაქციაზე:
   *   5 წმ ლოდინი → ბალანსი refund-მდე → Refund (თანხა) → API 200
   *   → refund-ის სტატუსი Success (თუ ეგრევე არ შეიცვალა — ვამოწმებთ ყოველ 5 წმ-ში, მაქს. 60 წმ)
   *   → ტრანზაქციის სტატუსი (Partially Refunded / Refunded) → ბალანსს დააკლდა დაბრუნებული თანხა
   */
  private async refund(tx: any, amount: number, expectedStatus: 'PARTIALLY_REFUNDED' | 'REFUNDED') {
    const { t, page } = this;
    const cur = tx.currencyCode;
    const r = (n: number) => Math.round(n * 100) / 100;
    // მომხმარებელს რა უბრუნდება: partial → ზუსტად თანხა · full → თანხა + მისი საკომისიო (Customer pays it)
    const returned = r(expectedStatus === 'REFUNDED' ? amount + (tx.senderCommissionAmount || 0) : amount);
    const label = expectedStatus === 'REFUNDED' ? 'Refunded' : 'Partially Refunded';

    // 1️⃣ 5 წმ ლოდინი → ბალანსი refund-მდე
    await page.waitForTimeout(5_000);
    const before = await this.payInBalance(cur);
    console.log(`💰 Pay-in ${cur} refund-მდე (tx ${tx.id}): ${before}`);

    // 2️⃣ Refund → თანხა → Refund
    await t.openTx(tx.id);
    await t.drawerRefundBtn().click();
    await expect(t.refundMax()).toHaveText(`Refund amount (Max ${tx.amount.toFixed(2)} ${cur})`);
    await t.refundAmount().fill(String(amount));
    await pause(page); // 👀
    const [res] = await Promise.all([page.waitForResponse(r => r.url().includes('/generic-transaction/refund')), t.refundConfirm().click()]);
    expect(res.request().postDataJSON()).toEqual({ genericTransactionId: tx.id, amount });
    expect(res.status(), `refund API: ${await res.text()}`).toBe(200);
    await expect(t.refundModal()).toBeHidden();

    // 3️⃣ refund-ის სტატუსი → Success (ვიცდით, სანამ შეიცვლება)
    let refunds: Awaited<ReturnType<RefundHelper['openTxRefunds']>> = [];
    await expect(async () => {
      refunds = await this.openTxRefunds(tx.id);
      console.log(`   ⏳ refund tx ${tx.id}: ${refunds.map(x => `${x.refundAmount} ${x.refundStatus}`).join(', ') || '—'}`);
      expect(refunds, 'refund-ების რაოდენობა').toHaveLength(1);
      expect(refunds[0].refundStatus, 'refund-ის სტატუსი').toBe('SUCCESS');
    }).toPass({ timeout: 60_000, intervals: [5_000] });
    expect(Number(refunds[0].refundAmount), 'მომხმარებელს დაუბრუნდა').toBeCloseTo(returned, 2);
    await expect(t.txDrawer()).toContainText(label);
    await expect(t.txDrawer()).toContainText(/Refunds \(1\)/i);
    await expect(t.txDrawer()).toContainText(/Success/);
    await pause(page); // 👀
    await page.keyboard.press('Escape');

    // 4️⃣ ტრანზაქცია სიაში: სტატუსი + დაბრუნებული / დარჩენილი თანხა
    const after = await this.findTx(tx.uuid);
    expect(after.status, `ტრანზაქცია ${tx.id}: სტატუსი`).toBe(expectedStatus);
    expect(after.refundedAmount, 'დაბრუნებული თანხა').toBeCloseTo(amount, 2);
    expect(after.amount, 'დარჩენილი თანხა').toBeCloseTo(tx.initialAmount - amount, 2);

    // 5️⃣ ბალანსი refund-ის შემდეგ: დააკლდა რაც მომხმარებელს დაუბრუნდა
    const balAfter = await this.payInBalance(cur);
    const expected = r(before - returned);
    console.log(`↩️ ${label}: tx ${tx.id} → refund ${amount}, დაუბრუნდა ${returned} ${cur} · refund ${refunds[0].refundStatus} · Pay-in ${before} → ${balAfter} (უნდა ${expected})`);
    expect(balAfter, `Pay-in ${cur} ${label}-ის შემდეგ`).toBeCloseTo(expected, 2);
    return returned;
  }

  async partialAndFullRefund(config: { amount: number; partial: number; card: CardBank; branch: string }) {
    const { amount, partial, card, branch } = config;

    // 1️⃣ ლინკი  2️⃣ ორი გადახდა
    // ♻️ მუდმივი "autotest refund" ლინკი (Multiple use) — თუ არ არსებობს, ერთხელ იქმნება
    const link = await new PaymentLinksHelper(this.page).ensureLink({ name: 'autotest refund', type: 'Multiple use', amount });
    const pay1 = await this.payByLink(link, card, 1);
    const pay2 = await this.payByLink(link, card, 2);
    const tx1 = await this.findTx(pay1);
    const tx2 = await this.findTx(pay2);
    for (const tx of [tx1, tx2]) {
      expect(tx.initialAmount).toBe(amount);
      expect(tx.refundedAmount).toBe(0);
    }
    console.log(`🧾 ტრანზაქციები: ${tx1.id} (${tx1.status}), ${tx2.id} (${tx2.status})`);

    // 3️⃣ Partial  4️⃣ Full — თითოზე: 5 წმ → ბალანსი → refund → Success → ბალანსი
    await this.refund(tx1, partial, 'PARTIALLY_REFUNDED');
    await this.refund(tx2, amount, 'REFUNDED');
  }
}
