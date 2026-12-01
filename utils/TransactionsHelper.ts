import { expect, Page } from '@playwright/test';
import { ACTIVE_COLUMNS, HIDDEN_COLUMNS, TransactionsPage, TX_FILTERS, TxFilterGroup } from '../pages/TransactionsPage';
import { pause } from './pause';

const FILTER_API = /\/api\/v1\/generic-transaction\/filter/;

/**
 * 🔁 Transactions — ძებნა, სვეტები, ფილტრები
 *   ტესტები: tests/transactions.spec.ts · selector-ები: pages/TransactionsPage.ts
 */
export class TransactionsHelper {
  private t: TransactionsPage;

  constructor(private page: Page) {
    this.t = new TransactionsPage(page);
  }

  /** გვერდის გახსნა + სიის პასუხი (ტრანზაქციები API-დან) */
  private async open() {
    const [res] = await Promise.all([this.page.waitForResponse(r => FILTER_API.test(r.url())), this.t.open()]);
    await expect(this.t.txRows().first()).toBeVisible();
    return (await res.json()).value.transactionsPage as { totalElements: number; content: any[] };
  }

  /**
   * 🔎 ID-ით ძებნა: ტრანზაქციაზე დაკლიკება → Transaction ID → ძებნაში → მხოლოდ ეს ტრანზაქცია → Clear filters → ისევ ყველა
   */
  async searchByTransactionId() {
    const { t, page } = this;
    const list = await this.open();
    const total = (await t.pagination().innerText()).split(' of ')[1];
    console.log(`📋 Transactions: სულ ${total} (გვერდზე ${await t.txRows().count()})`);
    await pause(page); // 👀

    // ტრანზაქციაზე დაკლიკება → დეტალები → Transaction ID
    const row = t.txRows().nth(1);
    const rowText = (await row.innerText()).replace(/\s+/g, ' ').trim();
    await row.click();
    await expect(page).toHaveURL(/\/transactions\?tx=\d+/);
    const txId = await t.drawerTxId();
    expect(page.url(), 'URL-ში იგივე ID').toContain(`tx=${txId}`);
    console.log(`🧾 დაკლიკებული: ${rowText} → Transaction ID ${txId}`);
    await pause(page); // 👀
    await page.keyboard.press('Escape');
    await expect(t.txDrawer()).toBeHidden();

    // ID → ძებნა → მხოლოდ ეს ტრანზაქცია
    const [res] = await Promise.all([
      page.waitForResponse(r => FILTER_API.test(r.url()) && r.request().postDataJSON()?.senderInfo === txId),
      t.search().fill(txId),
    ]);
    const found = (await res.json()).value.transactionsPage.content;
    expect(found.map((x: any) => String(x.id)), `ძებნა "${txId}" → მხოლოდ ეს ტრანზაქცია`).toEqual([txId]);
    await expect(t.pagination()).toHaveText('1–1 of 1');
    await expect(t.txRows()).toHaveCount(1);
    await expect(t.txRows().first()).toContainText(rowText.match(/\d{2}:\d{2}:\d{2}/)![0]);
    console.log(`🔎 ძებნა "${txId}" → 1 ტრანზაქცია (id ${found[0].id}, ${found[0].amount} ${found[0].currencyCode})`);
    await pause(page); // 👀

    // Clear filters → ისევ ყველა
    await t.clearFilters().click();
    await expect(t.search()).toHaveValue('');
    await expect(t.pagination()).toHaveText(new RegExp(` of ${total}$`));
    console.log(`🧹 Clear filters → ისევ ყველა: ${await t.pagination().innerText()} (API: ${list.totalElements})`);
    await pause(page); // 👀
  }

  /**
   * 🧱 Edit columns: ყველა სვეტს ერთად ვრთავთ → ყველა ჩანს (ID-ში სწორი ID)
   *                  ყველას ერთად ვთიშავთ → დარჩა მხოლოდ Transaction (მუდმივი) · ბოლოს Reset to default
   */
  async toggleColumns() {
    const { t, page } = this;
    const all = [...ACTIVE_COLUMNS, ...HIDDEN_COLUMNS];
    const list = await this.open();
    await t.editColumnsBtn().click();
    await expect(t.columnCheckbox('Account')).toBeVisible();

    // 1️⃣ ყველა ჩართული → 11-ივე სვეტი ცხრილში
    for (const name of all) await t.columnCheckbox(name).setChecked(true);
    for (const name of all) {
      await expect(t.columnCheckbox(name)).toBeChecked();
      await expect(t.header(name), `სვეტი "${name}" უნდა ჩანდეს`).toBeVisible();
    }
    await expect(t.headers()).toHaveCount(all.length + 1); // + Transaction
    await expect(t.firstRowBehindMenu(), 'ID სვეტი: პირველი რიგის ID').toContainText(String(list.content[0].id));
    console.log(`➕ ყველა ჩავრთეთ → ${(await t.headers().allInnerTexts()).join(' | ')}`);
    await pause(page); // 👀

    // 2️⃣ ყველა გამორთული → დარჩა მხოლოდ Transaction
    for (const name of all) await t.columnCheckbox(name).setChecked(false);
    for (const name of all) {
      await expect(t.columnCheckbox(name)).not.toBeChecked();
      await expect(t.header(name), `სვეტი "${name}" უნდა გაქრეს`).toHaveCount(0);
    }
    await expect(t.headers()).toHaveCount(1);
    await expect(t.header('Transaction')).toBeVisible();
    console.log(`➖ ყველა გამოვრთეთ → ${(await t.headers().allInnerTexts()).join(' | ')}`);
    await pause(page); // 👀

    // 3️⃣ Reset to default → default სვეტები
    await t.resetColumns().click();
    for (const name of ACTIVE_COLUMNS) await expect(t.header(name)).toBeVisible();
    for (const name of HIDDEN_COLUMNS) await expect(t.header(name)).toHaveCount(0);
    await page.keyboard.press('Escape');
    console.log(`↩️ Reset to default → ${(await t.headers().allInnerTexts()).join(' | ')}`);
    await pause(page); // 👀
  }

  /**
   * 🎛️ Filters — ჯგუფის (Status / Payment Method) ღილაკები სათითაოდ, ერთ სესიაში
   *   თითოზე: წამოსული თითო ტრანზაქცია მართლა ამ ფილტრისაა (API: status / paymentMethod + ცხრილის რიგი)
   */
  async checkFilters(group: TxFilterGroup) {
    const { t, page } = this;
    const reqKey = group === 'Status' ? 'statuses' : 'paymentMethods';
    const field = group === 'Status' ? 'status' : 'paymentMethod';
    await this.open();

    for (const f of TX_FILTERS[group]) {
      await t.filtersBtn().click();
      await t.filtersClearAll().click();
      await t.filterOption(f.name).click();
      const [res] = await Promise.all([
        page.waitForResponse(r => FILTER_API.test(r.url()) && JSON.stringify(r.request().postDataJSON()?.[reqKey]) === JSON.stringify([f.value])),
        t.filtersApply().click(),
      ]);
      const data: any[] = (await res.json()).value.transactionsPage.content;

      // API: თითო ტრანზაქცია → field === ფილტრის მნიშვნელობა
      const wrong = data.filter(x => x[field] !== f.value).map(x => `${x.id}: ${x[field]}`);
      expect(wrong, `${f.name}: ტრანზაქცია, რომლის ${field} ≠ ${f.value}`).toEqual([]);

      // UI: ცხრილის თითო რიგში ეს სტატუსი / მეთოდი წერია
      if (data.length === 0) {
        await expect(t.txRows()).toHaveCount(0);
      } else {
        await expect(t.txRows()).toHaveCount(data.length);
        for (const row of await t.txRows().all()) await expect(row, `${f.name}: ცხრილის რიგი`).toContainText(f.row);
      }
      console.log(`✅ ${group} → ${f.name}: ${data.length ? `ყველა ${field} = ${f.value}` : 'ტრანზაქცია არ არის'}`);
      await pause(page); // 👀
    }
    await t.clearFilters().click();
  }

  /**
   * 🏪 ბრენჩის ტრანზაქციები: Date Range → Last 1 Year → Filters → POS terminal (ბრენჩი) → Apply
   *   • API: პერიოდი = ბოლო 1 წელი · branchId = არჩეული ბრენჩი
   *   • თითო ტრანზაქცია ამ ბრენჩისაა (მიმღები ან გამგზავნი = ბრენჩი) და პერიოდშია
   *   • ცხრილში ბრენჩის chip ჩანს, Filters · 1
   */
  async filterByBranch(branch: string) {
    const { t, page } = this;
    await this.open();

    // 1️⃣ Date Range → Last 1 Year
    await t.dateRangeBtn().click();
    const [yr] = await Promise.all([page.waitForResponse(r => FILTER_API.test(r.url())), t.datePreset('Last 1 Year').click()]);
    const { transactionDateFrom: from, transactionDateTo: to } = yr.request().postDataJSON();
    const days = (Date.parse(to) - Date.parse(from)) / 86_400_000;
    expect(days, `Last 1 Year: ${from} → ${to}`).toBeGreaterThanOrEqual(365);
    expect(days).toBeLessThanOrEqual(366);
    await expect(t.dateRangeBtn()).toContainText(/\d{4}–\d{4}/);
    console.log(`📅 Last 1 Year: ${from.slice(0, 10)} → ${to.slice(0, 10)} | ${await t.periodSummary().innerText()}`);
    await pause(page); // 👀

    // 2️⃣ Filters → POS terminal → ბრენჩი → Apply
    await t.filtersBtn().click();
    await t.filtersClearAll().click();
    await t.posTerminal().click();
    await t.posTerminal().fill(branch);
    await page.getByRole('option', { name: branch, exact: true }).click();
    await expect(t.posTerminal()).toHaveValue(branch);
    await pause(page); // 👀
    const [res] = await Promise.all([
      page.waitForResponse(r => FILTER_API.test(r.url()) && !!r.request().postDataJSON()?.branchId),
      t.filtersApply().click(),
    ]);
    const body = res.request().postDataJSON();
    const branchId: string = body.branchId[0];
    expect(body.transactionDateFrom, 'ფილტრმა პერიოდი შეინარჩუნა').toBe(from);
    const { content: data, totalElements } = (await res.json()).value.transactionsPage;

    // 3️⃣ თითო ტრანზაქცია: ამ ბრენჩისაა + პერიოდშია
    expect(data.length, `${branch}: ბოლო 1 წელში ტრანზაქციები უნდა იყოს`).toBeGreaterThan(0);
    const wrong = data
      .filter((x: any) => x.receiverUserId !== branchId && x.senderUserId !== branchId)
      .map((x: any) => `${x.id}: ${x.senderInfo} → ${x.recipientInfo}`);
    expect(wrong, `${branch}: სხვა ბრენჩის ტრანზაქცია`).toEqual([]);
    const outOfRange = data.filter((x: any) => x.transactionDate.slice(0, 10) < from.slice(0, 10) || x.transactionDate.slice(0, 10) > to.slice(0, 10)).map((x: any) => `${x.id}: ${x.transactionDate}`);
    expect(outOfRange, 'პერიოდს გარეთ ტრანზაქცია').toEqual([]);

    // UI: chip + Filters · 1 + რიგები
    await expect(t.filterChip(branch)).toBeVisible();
    await expect(t.filtersBtn()).toHaveAccessibleName('Filters · 1');
    await expect(t.txRows()).toHaveCount(data.length);
    console.log(`🏪 ${branch}: ${totalElements} ტრანზაქცია, ყველა ამ ბრენჩის (${data.map((x: any) => x.id).join(', ')})`);
    await pause(page); // 👀

    await t.clearFilters().click();
    await expect(t.filterChip(branch)).toHaveCount(0);
  }
}
