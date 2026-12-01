import { expect, Page } from '@playwright/test';
import { DashboardPage, FilterGroup, PAYOUT_FILTERS, PayoutsPage } from '../pages/DashboardPage';
import { pause } from './pause';

/**
 * 📤 Payouts — ტრანზაქციები და ფილტრები
 *   ტესტები: tests/payouts.spec.ts · selector-ები: pages/DashboardPage.ts (PayoutsPage)
 *
 *   1. Payouts გვერდი → ტრანზაქციების სია (რამდენია სულ)
 *   2. ტრანზაქციაზე დაკლიკება → დეტალები (Outgoing) → Transaction ID
 *   3. ID → ძებნაში → ამოაგდო მხოლოდ ეს ტრანზაქცია (იგივე თანხა / თარიღი)
 *   4. Clear filters → ძებნა გასუფთავდა → ისევ ყველა ტრანზაქცია
 */
export class PayoutsHelper {
  private d: DashboardPage;
  private p: PayoutsPage;

  constructor(private page: Page) {
    this.d = new DashboardPage(page);
    this.p = new PayoutsPage(page);
  }

  async searchByTransactionId() {
    const { d, p, page } = this;
    const filterApi = /\/distributor-hub\/transactions\/filter/;

    // 1️⃣ Payouts → სია
    const [list] = await Promise.all([d.waitApi(filterApi, 'POST'), p.open()]);
    const total = (await p.pagination().innerText()).split(' of ')[1];
    await expect(p.txRows().first()).toBeVisible();
    const rowsBefore = await p.txRows().count();
    console.log(`📋 Payouts: სულ ${total} ტრანზაქცია, გვერდზე ${rowsBefore}`);
    await pause(this.page); // 👀
    expect(list.status()).toBe(200);

    // 2️⃣ ტრანზაქციაზე დაკლიკება → დეტალები → Transaction ID
    const row = p.txRows().nth(1);
    const rowText = (await row.innerText()).replace(/\s+/g, ' ').trim();
    await row.click();
    await expect(page).toHaveURL(/\/payouts\?payout=\d+/);
    await expect(p.txDrawer()).toBeVisible();
    await expect(p.txDrawer()).toContainText('Outgoing');
    const txId = await p.drawerTxId();
    const amount = rowText.match(/[−-]?[\d.,]+ (GEL|USD|EUR)$/)![0];
    const time = rowText.match(/\d{2}:\d{2}:\d{2}/)![0];
    console.log(`🧾 დაკლიკებული: ${rowText} → Transaction ID ${txId}`);
    await pause(this.page); // 👀
    await p.txDrawer().getByRole('button', { name: 'Close' }).click();
    await expect(p.txDrawer()).toBeHidden();

    // 3️⃣ ID → ძებნა → მხოლოდ ეს ტრანზაქცია
    const [found] = await Promise.all([d.waitApi(filterApi, 'POST'), p.search().fill(txId)]);
    expect(found.request().postDataJSON().search, 'ძებნის request').toBe(txId);
    await expect(p.pagination()).toHaveText('1–1 of 1');
    await expect(p.txRows()).toHaveCount(1);
    await expect(p.txRows().first()).toContainText(amount.replace('-', '−'));
    await expect(p.txRows().first()).toContainText(time);
    console.log(`🔎 ძებნა "${txId}" → 1 ტრანზაქცია: ${amount}, ${time}`);
    await pause(this.page); // 👀

    // 4️⃣ Clear filters → ისევ ყველა
    const [cleared] = await Promise.all([d.waitApi(filterApi, 'POST'), p.clearFilters().click()]);
    expect(cleared.request().postDataJSON().search, 'Clear filters-ის შემდეგ ძებნა არ უნდა იგზავნებოდეს').toBeUndefined();
    await expect(p.search()).toHaveValue('');
    await expect(p.pagination()).toHaveText(new RegExp(` of ${total}$`));
    await expect(p.txRows()).toHaveCount(rowsBefore);
    await expect(p.clearFilters()).toBeHidden();
    console.log(`🧹 Clear filters → ისევ ყველა: ${await p.pagination().innerText()}`);
    await pause(this.page); // 👀
  }

  /**
   * 🎛️ Filters — ერთი ჯგუფის (Direction / Type / Currency) ყველა ღილაკი სათითაოდ, ერთ სესიაში
   *   თითოზე: Filters → Clear all → ღილაკი → Apply → წამოსული თითო ტრანზაქცია მართლა ამ ფილტრისაა:
   *     Type → operationType (მაგ. EXTERNAL_TRANSFER) · Direction → direction · Currency → currency
   *   (რაოდენობას არ ვამოწმებთ — მხოლოდ ტრანზაქციების ტიპს)
   */
  async checkFilters(group: FilterGroup) {
    const { p, page } = this;
    const filterApi = /\/distributor-hub\/transactions\/filter/;
    const field = { Direction: 'direction', Type: 'operationType', Currency: 'currency' }[group];
    const reqKey = { Direction: 'direction', Type: 'operationTypes', Currency: 'currency' }[group];

    await p.open();
    for (const f of PAYOUT_FILTERS[group]) {
      await p.filtersBtn().click();
      await p.filtersClearAll().click();
      await p.filterOption(group, f.name).click();
      // ვიჭერთ სწორედ ამ ფილტრის პასუხს (request-ში ფილტრი წერია) — გვერდის თავდაპირველი სია არ აგვერიოს
      const [res] = await Promise.all([
        page.waitForResponse(r => filterApi.test(r.url()) && JSON.stringify(r.request().postDataJSON()?.[reqKey]) === JSON.stringify(group === 'Type' ? [f.value] : f.value)),
        p.filtersApply().click(),
      ]);
      const { data } = (await res.json()).value;

      // თითო ტრანზაქცია: field === ფილტრის მნიშვნელობა
      const wrong = data.filter((t: any) => t[field] !== f.value).map((t: any) => `${t.referenceId}: ${t[field]}`);
      expect(wrong, `${f.name}: ტრანზაქცია, რომლის ${field} ≠ ${f.value}`).toEqual([]);
      console.log(`✅ ${group} → ${f.name}: ${data.length ? `ყველა ${field} = ${f.value} (${[...new Set(data.map((t: any) => t[field]))]})` : 'ტრანზაქცია არ არის'}`);
      await pause(this.page); // 👀
    }
    await p.clearFilters().click();
    await pause(this.page); // 👀
  }
}
