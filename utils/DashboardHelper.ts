import { expect, Page } from '@playwright/test';
import { CardBank, CardPaymentPage, Currency, DashboardPage, MoveMoneyPage, parseAmount, periodRange } from '../pages/DashboardPage';
import { pause } from './pause';
import { GmailHelper } from './GmailHelper';

/**
 * 🏠 Dashboard — Add money (ბალანსის შევსება ბარათით)
 *   ტესტები: tests/dashboard.spec.ts · selector-ები: pages/DashboardPage.ts
 *
 *   1. dashboard → ვალუტა → ბალანსი გადახდამდე (ეკრანიდან)
 *   2. Add money → თანხა → Continue to payment → Bank card → ბარათი → OTP (Gmail) → Verify
 *   3. ვბრუნდებით dashboard-ზე → 5 წმ → refresh → ბალანსი გადახდის შემდეგ
 *   4. ბალანსს დაემატა amount − receiver-ის საკომისიო (sender-ს საკომისიო არ ეკისრება)
 */
export class DashboardHelper {
  private d: DashboardPage;
  private mm: MoveMoneyPage;

  constructor(private page: Page) {
    this.d = new DashboardPage(page);
    this.mm = new MoveMoneyPage(page);
  }

  async addMoneyAndPay(config: { amount: number; currency: Currency; card: CardBank }) {
    const { d, mm, page } = this;
    const { amount, currency: cur, card } = config;
    const gmail = new GmailHelper(process.env.GMAIL_USER!, process.env.GMAIL_APP_PASSWORD!);
    await gmail.deleteOldOTPEmails();

    // 1️⃣ ბალანსი გადახდამდე — dashboard-ის ეკრანიდან
    await d.open();
    await d.selectCurrency(cur);
    const before = parseAmount(await d.totalAmount().innerText());
    console.log(`💰 ${cur} ბალანსი გადახდამდე: ${before}`);

    // 2️⃣ Add money → თანხა → Continue to payment → გადახდის გვერდი (ახალი ტაბი)
    await d.action('Add money').click();
    await expect(page).toHaveURL(new RegExp(`/move-money\\?action=add&currency=${cur}`));
    await mm.amount().fill(String(amount));
    await pause(this.page); // 👀
    const [payTab] = await Promise.all([page.context().waitForEvent('page'), mm.submit('Continue to payment').click()]);
    await expect(payTab).toHaveURL(/web\.appdev\.keepz\.me\/pay/, { timeout: 30_000 });

    const pay = new CardPaymentPage(payTab);
    await pay.chooseBankCard();
    await pay.payWithCard(card, gmail);
    // გადახდის შედეგი: payment-failed / status=FAIL → ვაჩერებთ ბანკის შეცდომის კოდით
    await payTab.waitForURL(/web\.appdev\.keepz\.me/, { timeout: 60_000 }).catch(() => {});
    const failed = await payTab.waitForURL(/payment-failed|status=FAIL/, { timeout: 15_000 }).then(() => true).catch(() => false);
    if (failed) {
      const code = new URL(payTab.url()).searchParams.get('statusCode');
      throw new Error(`❌ გადახდა ჩავარდა (${card} ბარათი, ${amount} ${cur}) — statusCode ${code}\n   ${payTab.url()}`);
    }
    console.log(`✅ გადახდა დასრულდა (${card} ბარათი, ${amount} ${cur})`);

    // 3️⃣ ვბრუნდებით dashboard-ზე → 5 წმ → refresh → ბალანსი
    if (!payTab.isClosed()) await payTab.close();
    await page.bringToFront();
    await page.waitForTimeout(5_000);
    const { tx } = await d.open();
    await d.selectCurrency(cur);
    const after = parseAmount(await d.totalAmount().innerText());

    // 4️⃣ რამდენი დაემატა: amount − receiver-ის საკომისიო
    const top = tx.find(t => t.operationType === 'TOP_UP' && t.initialAmount === amount && t.currencyCode === cur);
    expect(top, `ტრანზაქცია TOP_UP ${amount} ${cur} ვერ მოიძებნა`).toBeTruthy();
    const fee = top.receiverCommissionAmount || 0;
    const added = Math.round((after - before) * 100) / 100;
    const expected = Math.round((amount - fee) * 100) / 100;
    console.log(`📊 ${cur}: იყო ${before} → გახდა ${after} | შევავსეთ ${amount}, საკომისიო ${fee} → უნდა დამატებოდა ${expected}, დაემატა ${added}`);
    await pause(this.page); // 👀

    expect(added, `${cur} ბალანსს უნდა დამატებოდა ${expected} (${amount} − ${fee}), დაემატა ${added}`).toBeCloseTo(expected, 2);
    expect(top.senderCommissionAmount || 0, 'sender-ს საკომისიო არ ეკისრება').toBe(0);
  }

  /**
   * 📅 Getting paid — პერიოდის ღილაკები (ერთ სესიაში): 7 days → 30 days → 90 days → Custom
   *   თითოზე: დაკლიკება → არჩეულია → API (dashboard/cards) ახალი პერიოდით → Income-ის სათაური შეიცვალა
   *   Custom → გამოჩნდა Date Range ველი
   *   (ციფრების სიზუსტეს აქ არ ვამოწმებთ — მხოლოდ დაკლიკება და პერიოდის გადართვა)
   */
  async clickPeriods() {
    const { d, page } = this;
    await d.open();

    for (const days of [7, 30, 90]) {
      const name = `${days} days` as '7 days' | '30 days' | '90 days';
      const { startDate, endDate } = periodRange(days);
      const [res] = await Promise.all([d.waitApi('/api/v1/dashboard/cards'), d.periodRadio(name).click()]);
      await expect(d.periodRadio(name)).toBeChecked();
      expect(res.status()).toBe(200);
      const url = new URL(res.url());
      console.log(`📅 ${name}: ${url.searchParams.toString()}`);
      expect(res.url(), `${name}: API-ს პერიოდი`).toContain(startDate);
      expect(res.url()).toContain(endDate);
      await expect(d.incomeLabel()).toHaveText(`Income · Last ${days} days`);
      await expect(d.incomeValue()).toBeVisible();
      console.log(`✅ ${name} → ${await d.incomeLabel().innerText()} = ${await d.incomeValue().innerText()}`);
      await pause(this.page); // 👀
    }

    await d.periodRadio('Custom').click();
    await expect(d.periodRadio('Custom')).toBeChecked();
    const range = d.gettingPaid.getByRole('textbox', { name: 'Date Range' }).or(d.gettingPaid.getByRole('group', { name: 'Date Range' }));
    await expect(range.first()).toBeVisible();
    await expect(d.incomeLabel()).toBeVisible();
    console.log(`✅ Custom → Date Range: ${await range.first().inputValue().catch(() => range.first().innerText())} | ${await d.incomeLabel().innerText()}`);
    await pause(this.page); // 👀
    await page.waitForTimeout(500);
  }
}
