import { expect, Page } from '@playwright/test';
import { LINK_ACTIVE_COLUMNS, LINK_FIELDS, LINK_HIDDEN_COLUMNS, LINK_STATUSES, LinkField, LinkStatus, PaymentLinksPage, payPageUrl } from '../pages/PaymentLinksPage';
import { pause } from './pause';

/** Last 1 Year-ის პასუხი: startDate = ზუსტად 1 წლის წინ (გვერდის გახსნისას წამოსული 1 თვის პასუხი არ აგვერიოს) */
const isLastYearList = (url: string) => {
  if (!url.includes('/merchant/product/filter')) return false;
  const start = new URL(url).searchParams.get('startDate');
  const y = new Date(); y.setFullYear(y.getFullYear() - 1);
  return start === y.toISOString().slice(0, 10) || start === `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`;
};

export type LinkType = 'Single use' | 'Multiple use';

/**
 * 🔗 Links — გადახდის ლინკის შექმნა (ერთჯერადი / მრავალჯერადი)
 *   ტესტები: tests/links.spec.ts · selector-ები: pages/PaymentLinksPage.ts
 *
 *   1. Links → New payment link → ტიპი → სახელი / ბრენჩი / თანხა / საკომისიო → Create link
 *   2. API: isDisposable (Single = true · Multiple = false) → პასუხში ლინკი · "Payment link created"
 *   3. სიაში: სახელი · თანხა · ტიპი (Single / Multiple) · სტატუსი New · Copy link = API-ს ლინკი
 *   4. დეტალები: Type · Branch · Link ID · ლინკი
 *   5. (editAdditionalFields) Edit → Additional fields → ველები (მაქს. 2) + Show these fields to payer → Save
 *      → ლინკი გადამხდელის მხრიდან: გადახდის გვერდზე ჩანს არჩეული ველები
 */
export class PaymentLinksHelper {
  private links: PaymentLinksPage;

  constructor(private page: Page) {
    this.links = new PaymentLinksPage(page);
  }

  async createLink(config: { type: LinkType; amount: number; branch: string; fee?: 'Customer pays it' | 'We absorb it'; name?: string }) {
    const { links, page } = this;
    const { type, amount, branch, fee = 'Customer pays it' } = config;
    const name = config.name ?? `autotest ${type === 'Single use' ? 'single' : 'multiple'} ${Date.now()}`;
    const short = type === 'Single use' ? 'Single' : 'Multiple';

    // 1️⃣ ფორმა
    await links.open();
    await links.newLinkBtn().click();
    await expect(page).toHaveURL(/\/payment-links\/create/);
    await expect(page.getByRole('heading', { name: 'New payment link', level: 1 })).toBeVisible();
    await links.type(type).check();
    await expect(links.type(type)).toBeChecked();
    await links.name().fill(name);
    await links.branch().click();
    await links.option(branch).click();
    await links.amount().fill(String(amount));
    await links.fee().click();
    await links.option(fee).click();
    await pause(page); // 👀

    // 2️⃣ Create link → API
    const [res] = await Promise.all([
      page.waitForResponse(r => r.url().includes('/merchant/product/advanced') && r.request().method() === 'POST'),
      links.createBtn().click(),
    ]);
    const body = res.request().postDataJSON();
    expect(res.status()).toBe(200);
    expect(body, 'Create link-ის request').toMatchObject({
      name, amount: String(amount), currency: 'GEL', isDisposable: type === 'Single use',
      ownerType: 'BRANCH', commissionType: fee === 'Customer pays it' ? 'SENDER' : 'RECEIVER',
    });
    const url: string = (await res.json()).value;
    expect(url, 'ლინკი').toMatch(/^https:\/\/tiny\.dev\.keepz\.me\/\w+$/);
    await expect(links.createdPopup()).toBeVisible();
    console.log(`🔗 ${type}: "${name}" → ${url}`);
    await pause(page); // 👀
    await links.okBtn().click();

    // 3️⃣ სიაში: სახელი / თანხა / ტიპი / სტატუსი + Copy link
    await expect(page).toHaveURL(/\/payment-links$/);
    const row = links.row(name);
    await expect(row).toContainText(`${amount.toFixed(2)} GEL`);
    await expect(row).toContainText(short);
    await expect(row).toContainText('New');
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await links.copyBtn(name).click();
    await expect(row.getByRole('status')).toHaveText('Copied');
    await expect.poll(() => page.evaluate(() => (globalThis as any).navigator.clipboard.readText()), { message: 'Copy link = API-ს ლინკი' }).toBe(url);
    const id = (await row.innerText()).match(/ID (\d+)/)![1];
    console.log(`📋 სიაში: ${(await row.innerText()).replace(/\s+/g, ' ').trim()}`);
    await pause(page); // 👀

    // 4️⃣ დეტალები
    await row.getByText(name, { exact: true }).click();
    await expect(page).toHaveURL(/\/payment-links\?link=/);
    await expect(links.details()).toBeVisible();
    await expect(links.details().getByRole('heading', { name, level: 3 })).toBeVisible();
    await expect(links.details()).toContainText(url);
    await expect(links.details()).toContainText(`${amount.toFixed(2)} GEL`);
    await expect(links.detailsValue('Type')).toHaveText(type);
    await expect(links.detailsValue('Branch')).toHaveText(branch);
    await expect(links.detailsValue('Link ID')).toContainText(id);
    await expect(links.details()).toContainText('No payments yet');
    console.log(`✅ ${type}: დეტალებში Type "${type}", Branch "${branch}", Link ID ${id}`);
    await pause(page); // 👀
    const productId = new URL(page.url()).searchParams.get('link')!;
    const receiverId: string = body.ownerId;
    await page.keyboard.press('Escape');
    return { name, url, productId, receiverId };
  }

  /**
   * ✏️ ლინკის Edit → Additional fields → ველები (Label + Value + Show these fields to payer) → Save changes
   *   → API: transactionDetailFields = { KEY: { value, visibility: SHOW_ALWAYS } }
   *   → ლინკს ვხსნით როგორც გადამხდელი → გადახდის გვერდზე ჩანს მხოლოდ არჩეული ველები, თავისი მნიშვნელობით
   */
  async editAdditionalFields(link: { name: string; url: string; productId: string; receiverId: string }, fields: [LinkField] | [LinkField, LinkField]) {
    const { links, page } = this;
    const values = Object.fromEntries(fields.map(f => [f, `${f.replace(' ', '-').toUpperCase()}-${Date.now() % 100000}`])) as Record<LinkField, string>;

    // Edit
    await page.goto(page.url().replace(/\?.*$/, '') + `?link=${link.productId}`);
    await expect(links.details()).toBeVisible();
    await links.editBtn().click();
    await expect(page).toHaveURL(new RegExp(`/payment-links/update/${link.productId}`));
    await expect(page.getByRole('heading', { name: 'Edit payment link', level: 1 })).toBeVisible();
    await expect(links.name(), 'Edit ფორმა ლინკის მონაცემებით შეივსო').toHaveValue(link.name);
    await page.waitForLoadState('networkidle'); // ფორმა ყველა მონაცემის მოსვლის შემდეგ ხელახლა იხატება — ვიცდით
    // ძველი ველები (წინა გაშვებიდან) → მოხსნა + ხელახლა მონიშვნა → ერთი ცარიელი რიგი
    if (await links.additionalFields().isChecked()) await links.additionalFields().uncheck();
    await links.additionalFields().check();
    await expect(links.additionalFields()).toBeChecked();
    await expect(links.fieldLabel(0)).toBeVisible();
    await expect(links.fieldLabel(0)).toHaveValue('');

    // ველები: Label → Value → Show these fields to payer (ყოველ ველზე)
    for (const [i, f] of fields.entries()) {
      if (i > 0) await links.addFieldBtn().click();
      // Label: სია → ველი (თუ ფორმა შუაში ხელახლა დაიხატა — ვიმეორებთ)
      await expect(async () => {
        await links.fieldLabel(i).click();
        await links.option(f).click({ timeout: 3_000 });
        await expect(links.fieldLabel(i)).toHaveValue(f, { timeout: 2_000 });
      }).toPass({ timeout: 20_000 });
      await links.fieldValue(i).fill(values[f]);
      await links.fieldShow(i).check();
      await expect(links.fieldShow(i)).toBeChecked();
    }
    // მაქსიმუმ 2 ველი: მეორის შემდეგ "Add another field" ქრება
    if (fields.length === 2) await expect(links.addFieldBtn(), 'მე-2 ველის შემდეგ ახალი ველი აღარ ემატება').toHaveCount(0);
    else await expect(links.addFieldBtn()).toBeVisible();
    await pause(page); // 👀

    // Save changes → API
    const [res] = await Promise.all([
      page.waitForResponse(r => r.url().includes(`/merchant/product/${link.productId}`) && r.request().method() === 'PUT'),
      links.saveChangesBtn().click(),
    ]);
    expect(res.status()).toBe(200);
    const sent = res.request().postDataJSON();
    expect(sent.additionalFields).toBe(true);
    expect(sent.transactionDetailFields, 'Save changes-ის request: ველები').toEqual(
      Object.fromEntries(fields.map(f => [LINK_FIELDS[f], { value: values[f], visibility: 'SHOW_ALWAYS' }])),
    );
    await expect(page).toHaveURL(new RegExp(`/payment-links\\?link=${link.productId}`));
    console.log(`✏️ "${link.name}": ${fields.map(f => `${f} = ${values[f]}`).join(' · ')}`);

    // გადამხდელის მხრიდან: ლინკი → გადახდის გვერდი → ველები
    const pay = await page.context().newPage();
    const opened = await pay.goto(link.url).then(() => /web\.appdev\.keepz\.me\/pay/.test(pay.url())).catch(() => false);
    let payPage = pay;
    if (!opened) {
      console.log('⚠️ მოკლე ლინკი ვერ გაიხსნა → გადახდის გვერდი პირდაპირ (productId)');
      await pay.close();
      payPage = await page.context().newPage();
      await payPage.goto(payPageUrl(link.receiverId, link.productId));
    }
    await expect(payPage.getByText('Bank card', { exact: true })).toBeVisible({ timeout: 30_000 });
    for (const f of Object.keys(LINK_FIELDS) as LinkField[]) {
      const label = payPage.getByText(`${f}:`, { exact: true });
      if (fields.includes(f)) {
        await expect(label, `გადახდის გვერდზე უნდა ჩანდეს "${f}"`).toBeVisible();
        await expect(payPage.getByText(values[f], { exact: true }), `"${f}"-ის მნიშვნელობა`).toBeVisible();
      } else {
        await expect(label, `გადახდის გვერდზე არ უნდა ჩანდეს "${f}"`).toHaveCount(0);
      }
    }
    console.log(`👀 გადახდის გვერდზე ჩანს: ${fields.join(', ')} ✅`);
    await pause(payPage); // 👀
    await payPage.close();
  }

  /** ლინკის შექმნა (stromae T, 0.13 GEL) → Edit → Additional fields → გადახდის გვერდზე შემოწმება */
  async createLinkWithFields(type: LinkType, fields: [LinkField] | [LinkField, LinkField]) {
    const link = await this.ensureLink({ name: `autotest fields ${type === 'Single use' ? 'single' : 'multiple'}`, type, amount: 0.13 });
    await this.editAdditionalFields(link, fields);
  }

  /**
   * ✏️ ლინკის Edit → თანხა + ვალუტა + Valid to → Save changes
   *   → API: amount / currency / validUntil · დეტალებში და სიაში ახალი თანხა, ვალუტა, Expires
   *   → გადამხდელის მხრიდან: გადახდის გვერდზე ახალი თანხა ახალი ვალუტით
   */
  async editAmountCurrencyDate(link: { name: string; url: string; productId: string; receiverId: string },
    change: { amount: number; currency: 'GEL' | 'USD' | 'EUR'; validInDays: number }) {
    const { links, page } = this;
    const { amount, currency, validInDays } = change;
    const d = new Date(); d.setDate(d.getDate() + validInDays);
    const p2 = (n: number) => String(n).padStart(2, '0');
    const ui = `${p2(d.getDate())}-${p2(d.getMonth() + 1)}-${d.getFullYear()}`;           // 15-12-2026
    const api = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T00:00:00`;  // 2026-12-15T00:00:00
    const expires = `${d.getDate()} ${d.toLocaleString('en-GB', { month: 'short' })} ${d.getFullYear()}`; // 15 Dec 2026
    const symbol = { GEL: '₾', USD: '$', EUR: '€' }[currency];

    // Edit
    await page.goto(page.url().replace(/\?.*$/, '') + `?link=${link.productId}`);
    await expect(links.details()).toBeVisible();
    await links.editBtn().click();
    await expect(page).toHaveURL(new RegExp(`/payment-links/update/${link.productId}`));
    await expect(links.name()).toHaveValue(link.name);
    await page.waitForLoadState('networkidle'); // ფორმა ყველა მონაცემის მოსვლის შემდეგ ხელახლა იხატება

    // თანხა · ვალუტა · Valid to
    await links.amount().fill(String(amount));
    await links.currency().click();
    await links.option(currency).click();
    await expect(links.currency()).toHaveText(currency);
    await links.validTo().click();
    await page.keyboard.press('ControlOrMeta+a');
    await links.validTo().pressSequentially(ui.replace(/-/g, ''));
    await expect(links.validTo()).toHaveValue(ui);
    await expect(links.amount()).toHaveValue(String(amount));
    await pause(page); // 👀

    // Save changes → API
    const [res] = await Promise.all([
      page.waitForResponse(r => r.url().includes(`/merchant/product/${link.productId}`) && r.request().method() === 'PUT'),
      links.saveChangesBtn().click(),
    ]);
    expect(res.status()).toBe(200);
    expect(res.request().postDataJSON(), 'Save changes-ის request').toMatchObject({ amount: String(amount), currency, validUntil: api });
    console.log(`✏️ "${link.name}": ${amount} ${currency} · Valid to ${ui}`);

    // "Changes saved" → OK → სია + დეტალები
    await expect(links.changesSavedPopup()).toBeVisible();
    await pause(page); // 👀
    await links.changesSavedOk().click();
    await expect(links.changesSavedPopup()).toBeHidden();
    // დეტალები (შენახვის შემდეგ თავისით იხსნება) → სია
    await expect(links.details()).toContainText(`${amount.toFixed(2)} ${currency}`);
    await expect(links.details()).toContainText(`Expires ${expires}`);
    await page.keyboard.press('Escape');
    await expect(links.row(link.name)).toContainText(`${amount.toFixed(2)} ${currency}`);
    await expect(links.row(link.name)).toContainText(expires);
    console.log(`📋 სიაში: ${(await links.row(link.name).innerText()).replace(/\s+/g, ' ').trim()}`);
    await pause(page); // 👀

    // გადამხდელის მხრიდან: გადახდის გვერდზე ახალი თანხა / ვალუტა
    const pay = await page.context().newPage();
    let payPage = pay;
    const opened = await pay.goto(link.url).then(() => /web\.appdev\.keepz\.me\/pay/.test(pay.url())).catch(() => false);
    if (!opened) {
      console.log('⚠️ მოკლე ლინკი ვერ გაიხსნა → გადახდის გვერდი პირდაპირ (productId)');
      await pay.close();
      payPage = await page.context().newPage();
      await payPage.goto(payPageUrl(link.receiverId, link.productId));
    }
    await expect(payPage.getByText('Amount', { exact: true })).toBeVisible({ timeout: 30_000 });
    const amountBox = payPage.getByText('Amount', { exact: true }).locator('xpath=..');
    await expect(amountBox, 'გადახდის გვერდზე თანხა').toContainText(amount.toFixed(2));
    await expect(amountBox, 'გადახდის გვერდზე ვალუტა').toContainText(symbol);
    console.log(`👀 გადახდის გვერდზე: ${(await amountBox.innerText()).replace(/\s+/g, ' ')} ✅`);
    await pause(payPage); // 👀
    await payPage.close();
  }

  /** ლინკის შექმნა (0.13 GEL, stromae T) → Edit: თანხა + ვალუტა + თარიღი */
  async createAndEditAmount(type: LinkType, change: { amount: number; currency: 'GEL' | 'USD' | 'EUR'; validInDays: number }) {
    const link = await this.ensureLink({ name: `autotest edit ${type === 'Single use' ? 'single' : 'multiple'}`, type, amount: 0.13 });
    await this.editAmountCurrencyDate(link, change);
  }

  /** Filters → Clear all → (სტატუსი / თანხა) → Apply → ლინკების სიის პასუხი */
  private async applyFilter(set: () => Promise<void>, expectInUrl: RegExp) {
    const { links, page } = this;
    await links.filtersBtn().click();
    await links.filtersClearAll().click();
    await set();
    const [res] = await Promise.all([
      page.waitForResponse(r => r.url().includes('/merchant/product/filter') && expectInUrl.test(r.url())),
      links.filtersApply().click(),
    ]);
    expect(res.status()).toBe(200);
    const v = (await res.json()).value;
    return { data: (v.content ?? v) as any[], total: v.totalElements as number, url: res.url() };
  }

  /**
   * 🎛️ Filters → Status: 6-ივე სტატუსი სათითაოდ (ერთ სესიაში), Date Range = Last 1 Year
   *   (Deactivated-ისთვის ჯერ ვქმნით და ვთიშავთ ლინკს)
   *   თითოზე: API-ს states=<სტატუსი> → მინიმუმ 1 ლინკი · ყველა ამ სტატუსისაა (API + ცხრილის რიგი) · chip + Clear filters
   */
  /** ლინკის გამორთვა: Actions → Deactivate → "Deactivate this payment link?" → Deactivate → სტატუსი Deactivated */
  async deactivateLink(name: string) {
    const { links, page } = this;
    await links.open();
    await links.actionsBtn(name).click();
    await links.menuItem('Deactivate').click();
    await expect(page.getByRole('heading', { name: 'Deactivate this payment link?' })).toBeVisible();
    await pause(page); // 👀
    const [res] = await Promise.all([
      page.waitForResponse(r => r.url().includes('/merchant/product') && r.request().method() !== 'GET'),
      links.deactivateConfirm().click(),
    ]);
    expect(res.status(), `Deactivate API: ${res.request().method()} ${res.url()}`).toBe(200);
    await expect(page.getByText('Payment link deactivated', { exact: true })).toBeVisible();
    await pause(page); // 👀
    await links.changesSavedOk().click(); // OK (popup aria-hidden-ია → ტექსტით)
    await expect(links.row(name)).toContainText('Deactivated');
    console.log(`⛔ "${name}" → Deactivated (${res.request().method()} ${new URL(res.url()).pathname})`);
  }

  async filterByStatus() {
    const { links, page } = this;
    // Deactivated: ბოლო 1 წელში თუ არცერთი არ არის — მხოლოდ მაშინ ვქმნით და ვთიშავთ
    if (!(await this.findLinks({ states: 'DEACTIVATED' })).length) {
      const link = await this.createLink({ type: 'Single use', amount: 0.13, branch: 'stromae T' });
      await this.deactivateLink(link.name);
    }
    await links.open();
    // Date Range → Last 1 Year (ყველა სტატუსის ლინკი რომ მოხვდეს)
    await links.dateRangeBtn().click();
    const [yr] = await Promise.all([
      page.waitForResponse(r => isLastYearList(r.url())),
      links.datePreset('Last 1 Year').click(),
    ]);
    const period = new URL(yr.url()).searchParams;
    console.log(`📅 Last 1 Year: ${period.get('startDate')} → ${period.get('endDate')}`);
    await expect(links.dateRangeBtn()).toContainText(/\d{4}–\d{4}/);

    for (const [name, state] of Object.entries(LINK_STATUSES) as [LinkStatus, string][]) {
      const { data, total, url } = await this.applyFilter(() => links.filterStatus(name).click(), new RegExp(`states=${state}(&|$)`));
      expect(new URL(url).searchParams.get('startDate'), 'ფილტრმა 1 წლის პერიოდი შეინარჩუნა').toBe(period.get('startDate'));
      await expect(links.filterChip(name), `chip "${name}"`).toBeVisible();
      await expect(links.clearFilters()).toBeVisible();
      expect(total, `${name}: ბოლო 1 წელში ლინკი უნდა იყოს`).toBeGreaterThan(0);
      const wrong = data.filter(x => x.state !== state).map(x => `${x.qrCode}: ${x.state}`);
      expect(wrong, `${name}: სხვა სტატუსის ლინკი`).toEqual([]);
      await expect(links.rows()).toHaveCount(data.length);
      for (const row of await links.rows().all()) await expect(row, `${name}: ცხრილის რიგი`).toContainText(name);
      console.log(`✅ Status → ${name}: ${total ? `${total} ლინკი, ყველა ${state}` : 'ლინკი არ არის'}`);
      await pause(page); // 👀
    }
    await links.clearFilters().click();
    await expect(links.clearFilters()).toBeHidden();
  }

  /**
   * 💰 Filters → Amount: ჯერ ვქმნით 1.00 და 0.50 ლარიან ლინკებს, მერე:
   *   Min 0.5 · Max 1 → ორივე ჩანს, ყველა ლინკი 0.5–1-ის ფარგლებშია
   *   Min 1   · Max 1 → 1.00-იანი ჩანს, 0.50-იანი — არა, ყველა ლინკი = 1
   */
  async filterByAmount() {
    const { links, page } = this;
    const one = await this.ensureLink({ name: 'autotest amount 1.00', type: 'Multiple use', amount: 1 });
    const half = await this.ensureLink({ name: 'autotest amount 0.50', type: 'Multiple use', amount: 0.5 });
    await this.openLastYear();

    for (const [min, max] of [[0.5, 1], [1, 1]]) {
      const { data, total, url } = await this.applyFilter(async () => {
        await links.minAmount().fill(String(min));
        await links.maxAmount().fill(String(max));
      }, new RegExp(`minAmount=${min}&maxAmount=${max}`));
      await expect(links.filterChip(`Amount: ${min} – ${max}`), `chip "Amount: ${min} – ${max}"`).toBeVisible();
      await expect(links.clearFilters()).toBeVisible();
      const out = data.filter(x => x.amount < min || x.amount > max).map(x => `${x.qrCode}: ${x.amount} ${x.currency}`);
      expect(out, `Amount ${min}–${max}: ფარგლებს გარეთ ლინკი`).toEqual([]);
      const names = data.map(x => x.name);
      expect(names, `Amount ${min}–${max}: 1.00-იანი ლინკი უნდა ჩანდეს`).toContain(one.name);
      if (min <= 0.5) expect(names, `Amount ${min}–${max}: 0.50-იანი ლინკი უნდა ჩანდეს`).toContain(half.name);
      else expect(names, `Amount ${min}–${max}: 0.50-იანი ლინკი არ უნდა ჩანდეს`).not.toContain(half.name);
      for (const row of await links.rows().all()) {
        const amount = parseFloat((await row.innerText()).match(/(\d+\.\d{2}) (GEL|USD|EUR)/)![1]);
        expect(amount, `ცხრილში ${min}–${max}`).toBeGreaterThanOrEqual(min);
        expect(amount).toBeLessThanOrEqual(max);
      }
      console.log(`✅ Amount ${min}–${max}: ${total} ლინკი (${[...new Set(data.map(x => `${x.amount} ${x.currency}`))].join(', ')}) · ${url.split('?')[1].match(/minAmount=[^&]*&maxAmount=[^&]*/)![0]}`);
      await pause(page); // 👀
    }
    await links.clearFilters().click();
    await expect(links.clearFilters()).toBeHidden();
  }

  /** Links გვერდი + ბარათების (cards) და სიის (filter) პასუხები */
  private async openWithCards() {
    const { links, page } = this;
    const [cards, list] = await Promise.all([
      page.waitForResponse(r => r.url().includes('/merchant/product/cards')),
      page.waitForResponse(r => r.url().includes('/merchant/product/filter')),
      links.open(),
    ]);
    const c = (await cards.json()).value as { totalLinks: number; activeLinks: number; paidLinks: number; totalAmount: number };
    const total = (await list.json()).value.totalElements as number;
    // თითო სტატუსის რაოდენობა — იგივე სიის API, იგივე პერიოდი, states=<სტატუსი> (დამოუკიდებელი დათვლა ბარათებისთვის)
    const headers = Object.fromEntries(Object.entries(await list.request().allHeaders()).filter(([k]) => !k.startsWith(':')));
    const byState = {} as Record<string, number>;
    for (const state of Object.values(LINK_STATUSES)) {
      const u = new URL(list.url()); u.searchParams.set('pageSize', '1'); u.searchParams.set('states', state);
      byState[state] = (await (await page.request.get(u.toString(), { headers })).json()).value.totalElements;
    }
    const ui = {
      total: Number(await links.card('Total links').innerText()),
      active: Number(await links.card('Active').innerText()),
      collected: Number((await links.card('Collected').innerText()).replace(/,/g, '')),
    };
    return { api: c, listTotal: total, ui, byState };
  }

  /**
   * 📊 ბარათები: Total links · Active · Collected
   *   1. ეკრანზე = API (cards) · Total links = სიის რაოდენობა = 6-ივე სტატუსის ჯამი
   *      Active = New + Processing + Active (სტატუსის ფილტრით, დამოუკიდებლად დათვლილი)
   *   2. ახალი ლინკი → Total +1, Active +1
   *   3. იმ ლინკის Deactivate → Total იგივე, Active −1
   */
  async summaryCards() {
    const { page } = this;
    const check = async (step: string) => {
      const s = await this.openWithCards();
      expect(s.ui, `${step}: ბარათები ეკრანზე = API`).toEqual({ total: s.api.totalLinks, active: s.api.activeLinks, collected: s.api.totalAmount });
      expect(s.ui.total, `${step}: Total links = სიის რაოდენობა`).toBe(s.listTotal);
      // დამოუკიდებლად: Total = 6-ივე სტატუსის ჯამი · Active = New + Processing + Active (Paid / Expired / Deactivated — არა)
      const b = s.byState;
      const sum = Object.values(b).reduce((a, n) => a + n, 0);
      const activeSum = b.NEW + b.PROCESSING + b.ACTIVE;
      expect(s.ui.total, `${step}: Total links = ყველა სტატუსის ჯამი ${JSON.stringify(b)}`).toBe(sum);
      expect(s.ui.active, `${step}: Active = New ${b.NEW} + Processing ${b.PROCESSING} + Active ${b.ACTIVE}`).toBe(activeSum);
      console.log(`📊 ${step}: Total links ${s.ui.total} (= ${sum}) · Active ${s.ui.active} (= New ${b.NEW} + Processing ${b.PROCESSING} + Active ${b.ACTIVE}) · Collected ${s.ui.collected}`);
      await pause(page); // 👀
      return s.ui;
    };

    const before = await check('თავიდან');
    const link = await this.createLink({ type: 'Single use', amount: 0.13, branch: 'stromae T' });
    const created = await check('ახალი ლინკის შემდეგ');
    expect(created.total, 'ახალი ლინკი → Total links +1').toBe(before.total + 1);
    expect(created.active, 'ახალი ლინკი → Active +1').toBe(before.active + 1);
    expect(created.collected, 'Collected არ იცვლება').toBe(before.collected);

    await this.deactivateLink(link.name);
    const deactivated = await check('Deactivate-ის შემდეგ');
    expect(deactivated.total, 'Deactivate → Total links იგივე').toBe(created.total);
    expect(deactivated.active, 'Deactivate → Active −1').toBe(created.active - 1);
  }

  /**
   * 🔎 Search links: სახელით → მხოლოდ ეს ლინკი · Link ID-ით → მხოლოდ ეს ლინკი
   *   · არარსებული → ცარიელი · გასუფთავება → ისევ ყველა
   */
  async searchLinks() {
    const { links, page } = this;
    const link = await this.ensureLink({ name: 'autotest search', type: 'Multiple use', amount: 0.13 });
    const id = String((await this.findLinks({ search: link.name })).find(p => p.name === link.name).qrCode);
    const listTotal = await this.openLastYear(); // ბოლო 1 წელი (ხელახლა გამოყენებული ლინკი შეიძლება ძველი იყოს)

    const search = async (text: string) => {
      const [res] = await Promise.all([
        page.waitForResponse(r => r.url().includes('/merchant/product/filter') && new URL(r.url()).searchParams.get('searchText') === text),
        links.search().fill(text),
      ]);
      const v = (await res.json()).value;
      return { data: (v.content ?? v) as any[], total: v.totalElements as number };
    };

    // სახელით
    let r = await search(link.name);
    expect(r.data.map(x => x.name), `ძებნა "${link.name}"`).toEqual([link.name]);
    await expect(links.rows()).toHaveCount(1);
    await expect(links.rows().first()).toContainText(link.name);
    console.log(`🔎 სახელით "${link.name}" → 1 ლინკი`);
    await pause(page); // 👀

    // Link ID-ით
    r = await search(id);
    expect(r.data.map(x => String(x.qrCode)), `ძებნა ID ${id}`).toEqual([id]);
    await expect(links.rows()).toHaveCount(1);
    await expect(links.rows().first()).toContainText(`ID ${id}`);
    console.log(`🔎 Link ID ${id} → 1 ლინკი`);
    await pause(page); // 👀

    // არარსებული
    r = await search('zzz-no-such-link-123');
    expect(r.total, 'არარსებული ტექსტი → 0').toBe(0);
    await expect(links.rows()).toHaveCount(0);
    console.log('🔎 "zzz-no-such-link-123" → ლინკი არ არის');
    await pause(page); // 👀

    // გასუფთავება → ისევ ყველა
    r = await search('');
    expect(r.total, 'ძებნის გასუფთავება → ისევ ყველა').toBe(listTotal);
    await expect(links.pagination()).toHaveText(new RegExp(` of ${listTotal}$`));
    console.log(`🧹 ძებნა გასუფთავდა → ${await links.pagination().innerText()}`);
  }

  /** 🧱 Edit columns: ყველა ჩართული → ყველა ჩანს · ყველა გამორთული → დარჩა მხოლოდ Link · Reset to default */
  async toggleColumns() {
    const { links, page } = this;
    const all = [...LINK_ACTIVE_COLUMNS, ...LINK_HIDDEN_COLUMNS];
    await links.open();
    await links.editColumnsBtn().click();
    await expect(links.columnCheckbox('Amount')).toBeVisible();

    for (const n of all) await links.columnCheckbox(n).setChecked(true);
    for (const n of all) await expect(links.header(n), `სვეტი "${n}" უნდა ჩანდეს`).toBeVisible();
    await expect(links.headers()).toHaveCount(all.length + 1); // + Link
    console.log(`➕ ყველა ჩავრთეთ → ${(await links.headers().allInnerTexts()).join(' | ')}`);
    await pause(page); // 👀

    for (const n of all) await links.columnCheckbox(n).setChecked(false);
    for (const n of all) await expect(links.header(n), `სვეტი "${n}" უნდა გაქრეს`).toHaveCount(0);
    await expect(links.headers()).toHaveCount(1);
    await expect(links.header('Link')).toBeVisible();
    console.log(`➖ ყველა გამოვრთეთ → ${(await links.headers().allInnerTexts()).join(' | ')}`);
    await pause(page); // 👀

    await links.resetColumns().click();
    for (const n of LINK_ACTIVE_COLUMNS) await expect(links.header(n)).toBeVisible();
    for (const n of LINK_HIDDEN_COLUMNS) await expect(links.header(n)).toHaveCount(0);
    await page.keyboard.press('Escape');
    console.log(`↩️ Reset to default → ${(await links.headers().allInnerTexts()).join(' | ')}`);
  }

  /**
   * 🔳 Generate QR: ლინკი → Actions → Generate QR → ფანჯარაში სახელი, QR, ლინკი
   *   → Download → PNG ჩამოიტვირთა → QR-ს ვკითხულობთ სურათიდან → შიგნით ზუსტად ლინკის მისამართია
   */
  async generateQr() {
    const { links, page } = this;
    const link = await this.ensureLink({ name: 'autotest qr', type: 'Multiple use', amount: 0.13 });
    await this.openLastYear();
    await Promise.all([
      page.waitForResponse(r => r.url().includes('/merchant/product/filter') && new URL(r.url()).searchParams.get('searchText') === link.name),
      links.search().fill(link.name),
    ]);
    await links.actionsBtn(link.name).click();
    await links.menuItem('Generate QR').click();

    const modal = links.qrModal(link.name);
    await expect(modal).toBeVisible();
    await expect(modal.locator('canvas')).toBeVisible();
    await expect(modal.getByText(link.url, { exact: true }), 'ფანჯარაში ლინკი').toBeVisible();
    await pause(page); // 👀

    const [download] = await Promise.all([page.waitForEvent('download'), modal.getByRole('button', { name: 'Download' }).click()]);
    const fileName = download.suggestedFilename();
    expect(fileName, 'ფაილის სახელი').toBe(`${link.name.replace(/ /g, '-')}-qr.png`);
    const fs = require('fs');
    const png: Buffer = fs.readFileSync(await download.path());
    expect(png.subarray(0, 8).toString('hex'), 'ფაილი PNG-ია').toBe('89504e470d0a1a0a');

    // QR → ტექსტი (jsqr)
    const { PNG } = require('pngjs');
    const jsQR = require('jsqr');
    const img = PNG.sync.read(png);
    const qr = jsQR(new Uint8ClampedArray(img.data), img.width, img.height);
    expect(qr, 'სურათში QR კოდი უნდა იკითხებოდეს').toBeTruthy();
    expect(qr.data, 'QR-ში ლინკის მისამართი').toBe(link.url);
    console.log(`🔳 QR: ${fileName} (${img.width}×${img.height}, ${Math.round(png.length / 1024)} KB) → "${qr.data}" = ლინკი ✅`);
    await pause(page); // 👀
    await modal.getByRole('button', { name: 'Close' }).click();
  }

  /**
   * 🔍 ლინკები ბოლო 1 წლიდან (სიის API, გვერდის იგივე ავტორიზაციით) — ახალი ლინკის შექმნის ნაცვლად არსებულს ვიყენებთ
   *   search: ტექსტით · states: NEW / ACTIVE / DEACTIVATED …
   */
  async findLinks(opts: { search?: string; states?: string } = {}) {
    const { links, page } = this;
    const [first] = await Promise.all([page.waitForResponse(r => r.url().includes('/merchant/product/filter')), links.open()]);
    const headers = Object.fromEntries(Object.entries(await first.request().allHeaders()).filter(([k]) => !k.startsWith(':')));
    const u = new URL(first.url());
    const d = new Date(); const ymd = (x: Date) => x.toISOString().slice(0, 10);
    const yearAgo = new Date(d); yearAgo.setFullYear(d.getFullYear() - 1);
    u.searchParams.set('startDate', ymd(yearAgo)); u.searchParams.set('endDate', ymd(d));
    u.searchParams.set('pageSize', '50'); u.searchParams.set('searchText', opts.search ?? '');
    if (opts.states) u.searchParams.set('states', opts.states);
    const v = (await (await page.request.get(u.toString(), { headers })).json()).value;
    return (v.content ?? v) as any[];
  }

  /** ლინკის მისამართი / ბრენჩი — დეტალებიდან */
  async linkInfo(product: { id: string; name: string; ownerId: string }) {
    const { links, page } = this;
    await page.goto(`${new URL(page.url()).origin}/payment-links?link=${product.id}`);
    await expect(links.details()).toBeVisible();
    const url = (await links.details().getByText(/^https:\/\/tiny\.dev\.keepz\.me\//).first().innerText()).trim();
    await page.keyboard.press('Escape');
    return { name: product.name, url, productId: product.id, receiverId: product.ownerId };
  }

  /**
   * ♻️ მუდმივი სახელის ლინკი: თუ უკვე არსებობს (New / Active) — მას ვიყენებთ, თუ არა — ერთხელ ვქმნით
   *   (ყოველ გაშვებაზე ახალი ლინკი აღარ იქმნება)
   */
  async ensureLink(config: { name: string; type: LinkType; amount: number }) {
    const found = (await this.findLinks({ search: config.name }))
      .find(p => p.name === config.name && ['NEW', 'ACTIVE'].includes(p.state) && p.isDisposable === (config.type === 'Single use'));
    if (found) {
      console.log(`♻️ ვიყენებთ არსებულ ლინკს "${config.name}" (ID ${found.qrCode})`);
      return this.linkInfo(found);
    }
    console.log(`🆕 "${config.name}" ჯერ არ არსებობს → ვქმნით ერთხელ`);
    return this.createLink({ type: config.type, amount: config.amount, branch: 'stromae T', name: config.name });
  }

  /** Links → Date Range → Last 1 Year → სიის პასუხის საერთო რაოდენობა */
  async openLastYear() {
    const { links, page } = this;
    await links.open();
    await links.dateRangeBtn().click();
    const [res] = await Promise.all([page.waitForResponse(r => isLastYearList(r.url())), links.datePreset('Last 1 Year').click()]);
    await expect(links.dateRangeBtn()).toContainText(/\d{4}–\d{4}/);
    return (await res.json()).value.totalElements as number;
  }
}
