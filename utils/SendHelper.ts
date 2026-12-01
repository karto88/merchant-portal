import { expect, Page } from '@playwright/test';
import { Currency, DashboardPage, MoveMoneyPage, PayoutsPage, SYMBOL, TransferDialogs } from '../pages/DashboardPage';
import { pause } from './pause';

export type Direction = 'PAYIN_TO_PAYOUT' | 'PAYOUT_TO_PAYIN';

/**
 * 💸 Send — გადარიცხვა საკუთარ ბალანსებს შორის (Pay-in ⇄ Payout / ჰაბი)
 *   ტესტები: tests/send.spec.ts · selector-ები: pages/DashboardPage.ts
 *
 *   1. ბალანსები გადარიცხვამდე: Pay-in — Dashboard-ზე, Payout — Payouts გვერდზე
 *   2. Send: Pay-in → Payout (Dashboard → Send → To: Payout X balance)
 *            Payout → Pay-in (Dashboard → Send → From: Payout X balance → To ავტომატურად Pay-in X balance)
 *      → თანხა → Move → Transfer confirmation (From / To / Amount) → Confirm → "Money moved"
 *   3. 5 წმ → refresh → ბალანსები ორივეგან: ერთს აკლდება amount, მეორეს ემატება amount
 */
export class SendHelper {
  private d: DashboardPage;
  private mm: MoveMoneyPage;
  private payouts: PayoutsPage;
  private dlg: TransferDialogs;

  constructor(private page: Page) {
    this.d = new DashboardPage(page);
    this.mm = new MoveMoneyPage(page);
    this.payouts = new PayoutsPage(page);
    this.dlg = new TransferDialogs(page);
  }

  /** Pay-in ბალანსი (Dashboard → Balances) + Payout ბალანსი (Payouts) */
  private async readBalances(cur: Currency) {
    await this.d.open();
    const payIn = await this.d.rowAmount(cur);
    await this.payouts.open();
    const payout = await this.payouts.balance(cur);
    return { payIn, payout };
  }

  async transfer(config: { direction: Direction; currency: Currency; amount: number }) {
    const { d, mm, payouts, dlg, page } = this;
    const { direction, currency: cur, amount } = config;
    const toPayout = direction === 'PAYIN_TO_PAYOUT';
    const fromName = `${toPayout ? 'Pay-in' : 'Payout'} ${cur} balance`;
    const toName = `${toPayout ? 'Payout' : 'Pay-in'} ${cur} balance`;

    // 1️⃣ ბალანსები გადარიცხვამდე
    const before = await this.readBalances(cur);
    console.log(`💰 ${cur} გადარიცხვამდე: Pay-in ${before.payIn} | Payout ${before.payout}`);
    const available = toPayout ? before.payIn : before.payout;
    expect(available, `${fromName}-ზე არ არის საკმარისი თანხა (${available} < ${amount})`).toBeGreaterThanOrEqual(amount);

    // 2️⃣ Send ფორმა
    // Dashboard → ვალუტა → Send → Move money
    await d.open();
    await d.selectCurrency(cur);
    await d.action('Send').click();
    if (toPayout) {
      // FROM = Pay-in (default) → TO სიიდან Payout X balance
      await mm.combo('To').click();
      await page.getByRole('option', { name: new RegExp(`^${toName}`) }).click();
    } else {
      // FROM სიიდან Payout X balance (ჰაბი) → TO ავტომატურად Pay-in X balance
      await mm.combo('From').click();
      await page.getByRole('option', { name: new RegExp(`^${fromName}`) }).click();
      await expect(page.getByRole('group', { name: 'To' })).toContainText(toName);
    }
    await expect(page).toHaveURL(/\/move-money\?action=send/);
    await expect(mm.combo('From')).toContainText(fromName);
    await mm.amount().fill(String(amount));
    await pause(this.page); // 👀
    await dlg.moveBtn().click();

    // Transfer confirmation — From / To / Amount სწორია → Confirm
    await expect(dlg.confirmDialog()).toContainText(new RegExp(`From\\s*${fromName}\\s*To\\s*${toName}`));
    await expect(dlg.confirmDialog()).toContainText(`${amount.toFixed(2)} ${cur}`);
    await pause(this.page); // 👀
    const [res] = await Promise.all([
      d.waitApi(toPayout ? /\/distributor-hub\/transfers$/ : /\/distributor-hub\/transfers\/to-wallet$/, 'POST'),
      dlg.confirmBtn().click(),
    ]);
    const body = await res.json();
    expect(res.status(), `transfer API: ${JSON.stringify(body)}`).toBe(200);
    expect(body.value.status, 'transfer status').toBe('SUCCESS');
    expect(body.value.direction).toBe(toPayout ? 'WALLET_TO_HUB' : 'HUB_TO_WALLET');

    // Money moved
    await expect(dlg.successHeading()).toBeVisible();
    await expect(page.getByText(`${SYMBOL[cur]}${amount.toFixed(2)} moved from your ${toPayout ? 'Pay-in balance to your payout balance' : 'payout balance to your Pay-in balance'}`)).toBeVisible();
    console.log(`✅ ${fromName} → ${toName}: ${amount} ${cur} (tx ${body.value.genericTransactionId})`);
    await pause(this.page); // 👀
    await dlg.doneBtn().click();

    // 3️⃣ ვბრუნდებით Dashboard-ზე → 5 წმ → refresh → ბალანსები ორივეგან
    await d.open();
    await page.waitForTimeout(5_000);
    const after = await this.readBalances(cur);
    const r = (n: number) => Math.round(n * 100) / 100;
    const expPayIn = r(before.payIn + (toPayout ? -amount : amount));
    const expPayout = r(before.payout + (toPayout ? amount : -amount));
    console.log(`📊 ${cur}: Pay-in ${before.payIn} → ${after.payIn} (უნდა ${expPayIn}) | Payout ${before.payout} → ${after.payout} (უნდა ${expPayout})`);
    await pause(this.page); // 👀
    expect(after.payIn, `Pay-in ${cur} ბალანსი (Dashboard)`).toBeCloseTo(expPayIn, 2);
    expect(after.payout, `Payout ${cur} ბალანსი (Payouts)`).toBeCloseTo(expPayout, 2);
  }

  /**
   * 🏦 Cash out — Pay-in ბალანსიდან შენახულ IBAN-ზე გატანა
   *   1. Pay-in ბალანსი (Dashboard). თუ არ ჰყოფნის → ჯერ ჰაბიდან (Payout) გადმოვიტანთ საკმარის თანხას
   *   2. Dashboard: Cash out (Default IBAN უკვე არჩეულია) ან Send (TO: IBAN) → თანხა → Cash out → Transfer confirmation (From / IBAN / Amount) → Confirm → "Cashed out"
   *   3. Dashboard → 5 წმ → refresh → Pay-in ბალანსს დააკლდა amount
   */
  async cashOutToIban(config: { currency: Currency; amount: number; iban: string; via: 'Cash out' | 'Send' }) {
    const { d, mm, dlg, page } = this;
    const { currency: cur, amount, iban, via } = config;
    const r = (n: number) => Math.round(n * 100) / 100;

    // 1️⃣ Pay-in ბალანსი — თუ არ გვყოფნის, ჯერ ჰაბიდან
    await d.open();
    let before = await d.rowAmount(cur);
    if (before < amount) {
      const need = r(amount - before);
      console.log(`⚠️ Pay-in ${cur} ${before} < ${amount} → ჰაბიდან გადმოგვაქვს ${need}`);
      await this.transfer({ direction: 'PAYOUT_TO_PAYIN', currency: cur, amount: need });
      await d.open();
      before = await d.rowAmount(cur);
    }
    console.log(`💰 Pay-in ${cur} გატანამდე: ${before}`);

    // 2️⃣ Dashboard-ის ღილაკი: Cash out → TO-ში Default IBAN უკვე არჩეულია · Send → TO სიიდან ვირჩევთ IBAN-ს
    await d.selectCurrency(cur);
    await d.action(via).click();
    await expect(page).toHaveURL(/\/move-money\?action=send/);
    if (via === 'Cash out') {
      await expect(mm.combo('To'), `Cash out-მა TO-ში Default IBAN (${iban}) უნდა აირჩიოს`).toContainText(iban);
      await expect(mm.combo('To')).toContainText('Default');
    } else {
      await mm.combo('To').click();
      await dlg.ibanOption(iban).click();
    }
    await expect(mm.combo('To')).toContainText(iban);
    await expect(mm.combo('From')).toContainText(`Pay-in ${cur} balance`);
    await mm.amount().fill(String(amount));
    await pause(this.page); // 👀
    await expect(dlg.cashOutBtn()).toHaveText(`Cash out ${amount.toFixed(2)} ${cur}`);
    await dlg.cashOutBtn().click();

    // Transfer confirmation — From / IBAN / Amount → Confirm
    await expect(dlg.confirmDialog()).toContainText(new RegExp(`From\\s*Pay-in ${cur} balance\\s*IBAN`));
    await expect(dlg.confirmDialog()).toContainText(`${amount.toFixed(2)} ${cur}`);
    await pause(this.page); // 👀
    const [res] = await Promise.all([d.waitApi('/api/v1/wallet/cash-out', 'POST'), dlg.confirmBtn().click()]);
    const body = await res.json();
    expect(res.status(), `cash-out API: ${JSON.stringify(body)}`).toBe(200);
    // SUCCESS (ეგრევე) · PENDING (მუშავდება) · WAITING_FOR_SIGNATURE (სხვა ბანკი, მაგ. BOG — ხელმოწერას ელოდება)
    expect(['SUCCESS', 'PENDING', 'WAITING_FOR_SIGNATURE'], `cash-out status: ${body.value.status}`).toContain(body.value.status);
    console.log(`🧾 cash-out status: ${body.value.status}`);
    expect(body.value.amount).toBe(amount);

    // Cashed out
    await expect(dlg.cashedOutText()).toBeVisible();
    await expect(page.getByText(`${amount.toFixed(2)} ${cur} to ${iban}`)).toBeVisible();
    console.log(`✅ [${via} ღილაკი] Cash out ${amount} ${cur} → ${iban} (${body.value.iban}, tx ${body.value.transactionId})`);
    await pause(this.page); // 👀
    await dlg.doneBtn().click();

    // 3️⃣ 5 წმ → Dashboard (refresh) → Pay-in ბალანსი
    await page.waitForTimeout(5_000);
    await d.open();
    const after = await d.rowAmount(cur);
    const expected = r(before - amount);
    console.log(`📊 Pay-in ${cur}: ${before} → ${after} (უნდა ${expected})`);
    await pause(this.page); // 👀
    expect(after, `Pay-in ${cur} ბალანსს უნდა დაკლებოდა ${amount}`).toBeCloseTo(expected, 2);
  }
}
