import { expect, Page, Request } from '@playwright/test';
import { CardPaymentPage, DashboardPage, MoveMoneyPage, PayoutsPage, testCard } from '../pages/DashboardPage';
import { PaymentLinksPage, payPageUrl } from '../pages/PaymentLinksPage';
import { PosPage } from '../pages/PosPage';
import { PORTAL } from '../pages/PortalAuthPage';
import { TransactionsPage } from '../pages/TransactionsPage';
import { PaymentLinksHelper } from './PaymentLinksHelper';
import { pause } from './pause';
import { PosHelper } from './PosHelper';

/**
 * ⛔ ნეგატიური ქეისები — არასწორი მონაცემი → შეცდომა ჩანს და სერვერზე არაფერი იცვლება
 *   ტესტები: tests/negative.spec.ts
 */
export class NegativeHelper {
  private links: PaymentLinksPage;
  private pos: PosPage;
  private t: TransactionsPage;
  private d: DashboardPage;
  private mm: MoveMoneyPage;

  constructor(private page: Page) {
    this.links = new PaymentLinksPage(page);
    this.pos = new PosPage(page);
    this.t = new TransactionsPage(page);
    this.d = new DashboardPage(page);
    this.mm = new MoveMoneyPage(page);
  }

  /** ველის შეცდომის ტექსტი (MUI helper text) */
  private error(text: string | RegExp) { return this.page.locator('p.MuiFormHelperText-root').filter({ hasText: text }); }

  /** ვიჭერთ "ცვლილების" მოთხოვნებს (POST / PUT / DELETE) — ნეგატიურ ქეისში არცერთი არ უნდა წავიდეს */
  private watchMutations(pattern: RegExp) {
    const sent: Request[] = [];
    this.page.on('request', r => { if (r.method() !== 'GET' && pattern.test(r.url())) sent.push(r); });
    return { expectNone: (why: string) => expect(sent.map(r => `${r.method()} ${r.url()}`), `${why}: სერვერზე მოთხოვნა არ უნდა წასულიყო`).toEqual([]) };
  }

  // ════════════════════════════ 🔗 Links ════════════════════════════

  private async openCreateLink() {
    await this.page.goto(`${PORTAL}/payment-links/create`);
    await expect(this.page.getByRole('heading', { name: 'New payment link', level: 1 })).toBeVisible();
    await this.page.waitForLoadState('networkidle');
  }

  /** ცარიელი ფორმა → Create link → 4 სავალდებულო ველი წითლად, ლინკი არ იქმნება */
  async linkEmptyForm() {
    const net = this.watchMutations(/merchant\/product\/advanced/);
    await this.openCreateLink();
    await this.links.createBtn().click();
    await expect(this.error('This field is mandatory'), 'Payment name / Branch / Amount / Payment fee').toHaveCount(4);
    for (const f of [this.links.name(), this.links.branch(), this.links.amount()]) await expect(f).toHaveAttribute('aria-invalid', 'true');
    await expect(this.page).toHaveURL(/\/payment-links\/create/);
    await pause(this.page); // 👀
    net.expectNone('ცარიელი ფორმა');
    console.log('⛔ ცარიელი ფორმა → 4 × "This field is mandatory", ლინკი არ შეიქმნა');
  }

  /** თანხა: 0 → შეცდომა · "-5" / "abc" / "0.001" / "1000000" → ველი არასწორს არ იღებს */
  async linkInvalidAmount() {
    const net = this.watchMutations(/merchant\/product\/advanced/);
    await this.openCreateLink();
    const amount = this.links.amount();
    const typed = async (v: string) => { await amount.fill(''); await amount.pressSequentially(v); return amount.inputValue(); };

    expect(await typed('0')).toBe('0');
    await this.links.createBtn().click();
    await expect(this.error('Amount must be greater than 0')).toBeVisible();
    console.log('⛔ თანხა "0" → "Amount must be greater than 0"');

    for (const [v, kept, why] of [
      ['-5', '5', 'მინუსი არ იწერება'],
      ['abc', '', 'ასოები არ იწერება'],
      ['0.001', '0.00', 'მაქს. 2 ათწილადი'],
      ['1000000', '100000', 'მაქს. 6 ციფრი'],
    ]) {
      expect(await typed(v), `თანხა "${v}" (${why})`).toBe(kept);
      console.log(`⛔ თანხა "${v}" → "${kept}" (${why})`);
    }
    // 0.001 → 0.00 → ისევ "Amount must be greater than 0"
    await typed('0.001');
    await this.links.createBtn().click();
    await expect(this.error('Amount must be greater than 0'), '0.001 (→ 0.00) → შეცდომა').toBeVisible();
    await pause(this.page); // 👀
    net.expectNone('არასწორი თანხა');
  }

  /** Valid to წარსულში → "Date can't be in the past" */
  async linkPastDate() {
    const net = this.watchMutations(/merchant\/product\/advanced/);
    await this.openCreateLink();
    await this.links.validTo().click();
    await this.page.keyboard.press('ControlOrMeta+a');
    await this.links.validTo().pressSequentially('01012020');
    await this.links.createBtn().click();
    await expect(this.error("Date can't be in the past")).toBeVisible();
    await pause(this.page); // 👀
    net.expectNone('წარსული თარიღი');
    console.log('⛔ Valid to 01-01-2020 → "Date can\'t be in the past"');
  }

  /** Additional field: Label არჩეულია, Value ცარიელია → შეცდომა */
  async linkFieldWithoutValue() {
    const net = this.watchMutations(/merchant\/product\/advanced/);
    await this.openCreateLink();
    await this.links.additionalFields().check();
    await this.links.fieldLabel(0).click();
    await this.links.option('Order ID').click();
    await this.links.createBtn().click();
    await expect(this.links.fieldValue(0)).toHaveAttribute('aria-invalid', 'true');
    await expect(this.error('This field is mandatory').last()).toBeVisible();
    await pause(this.page); // 👀
    net.expectNone('ველი მნიშვნელობის გარეშე');
    console.log('⛔ Order ID Value-ს გარეშე → "This field is mandatory"');
  }

  /** გამორთული ლინკი → გადახდა: API 409 "Product qr is inactive!" · ეკრანზე "Link is expired" · ბარათის გვერდზე არ გადადის */
  async payDeactivatedLink() {
    const helper = new PaymentLinksHelper(this.page);
    // არსებული გამორთული ლინკი ბოლო 1 წლიდან (ახალს ვქმნით მხოლოდ თუ არცერთი არ არის)
    let product = (await helper.findLinks({ states: 'DEACTIVATED' }))[0];
    if (!product) {
      const created = await helper.createLink({ type: 'Single use', amount: 0.13, branch: 'stromae T' });
      await helper.deactivateLink(created.name);
      product = (await helper.findLinks({ search: created.name, states: 'DEACTIVATED' }))[0];
    }
    const link = { productId: product.id as string, receiverId: product.ownerId as string };
    console.log(`🔎 გამორთული ლინკი: "${product.name}" (ID ${product.qrCode})`);

    const pay = await this.page.context().newPage();
    await pay.goto(payPageUrl(link.receiverId, link.productId));
    await expect(pay.getByText('Bank card', { exact: true })).toBeVisible({ timeout: 30_000 });
    await pay.waitForTimeout(1500); // გვერდის API-ები (commission / convert)
    const [res] = await Promise.all([
      pay.waitForResponse(r => r.url().includes('/transaction/external/pay')),
      pay.getByText('Bank card', { exact: true }).click(),
    ]);
    expect(res.status(), 'გამორთულ ლინკზე გადახდა').toBe(409);
    const body = await res.json();
    expect(body).toMatchObject({ message: 'Product qr is inactive!', statusCode: 2104 });
    await expect(pay.getByText('Link is expired')).toBeVisible();
    expect(pay.url(), 'ბარათის გვერდზე არ უნდა გადასულიყო').not.toContain('ecommerce.ufc.ge');
    console.log(`⛔ გამორთული ლინკი → ${res.status()} "${body.message}" (${body.statusCode}) · ეკრანზე "Link is expired"`);
    await pause(pay); // 👀
    await pay.close();
  }

  /** ფილტრი Amount: Min > Max (5 – 1) → არცერთი ლინკი */
  async linkFilterMinGreaterThanMax() {
    await this.links.open();
    await this.links.filtersBtn().click();
    await this.links.filtersClearAll().click();
    await this.links.minAmount().fill('5');
    await this.links.maxAmount().fill('1');
    const [res] = await Promise.all([
      this.page.waitForResponse(r => r.url().includes('/merchant/product/filter') && /minAmount=5&maxAmount=1/.test(r.url())),
      this.links.filtersApply().click(),
    ]);
    expect((await res.json()).value.totalElements, 'Min 5 · Max 1 → 0 ლინკი').toBe(0);
    await expect(this.links.rows()).toHaveCount(0);
    await pause(this.page); // 👀
    console.log('⛔ Amount Min 5 > Max 1 → ლინკი არ არის');
  }

  // ════════════════════════════ 🏪 POS ════════════════════════════

  private async openNewPos() {
    await this.pos.open();
    await this.pos.newPosBtn().click();
    await expect(this.pos.name()).toBeVisible();
  }

  /** POS სახელის გარეშე → "This field is mandatory" */
  async posWithoutName() {
    const net = this.watchMutations(/branch\/create/);
    await this.openNewPos();
    await this.pos.createBtn().click();
    await expect(this.pos.name()).toHaveAttribute('aria-invalid', 'true');
    await expect(this.error('This field is mandatory')).toHaveCount(1);
    await pause(this.page); // 👀
    net.expectNone('POS სახელის გარეშე');
    console.log('⛔ POS სახელის გარეშე → "This field is mandatory"');
  }

  /** Dedicated IBAN / phone მონიშნულია, მაგრამ ცარიელია → ორივე სავალდებულო */
  async posDedicatedEmpty() {
    const net = this.watchMutations(/branch\/create/);
    await this.openNewPos();
    await this.pos.name().fill('autotest negative');
    await this.pos.dedicatedIban().check();
    await this.pos.dedicatedPhone().check();
    await this.pos.createBtn().click();
    await expect(this.error('This field is mandatory'), 'IBAN + Phone number').toHaveCount(2);
    await pause(this.page); // 👀
    net.expectNone('ცარიელი IBAN / ტელეფონი');
    console.log('⛔ Dedicated IBAN + phone ცარიელი → 2 × "This field is mandatory"');
  }

  /** ტელეფონი: "123" / 13 ციფრი → "Phone number is invalid" · ასოები არ იწერება */
  async posInvalidPhone() {
    const net = this.watchMutations(/branch\/create/);
    await this.openNewPos();
    await this.pos.name().fill('autotest negative');
    await this.pos.dedicatedPhone().check();
    const phone = this.pos.phone();
    for (const v of ['123', '5999999999999']) {
      await phone.fill('');
      await phone.pressSequentially(v);
      await this.pos.createBtn().click();
      await expect(this.error('Phone number is invalid'), `ტელეფონი "${v}"`).toBeVisible();
      console.log(`⛔ ტელეფონი "${v}" → "Phone number is invalid"`);
    }
    await phone.fill('');
    await phone.pressSequentially('abcdefghi');
    await expect(phone, 'ასოები არ იწერება').toHaveValue('');
    console.log('⛔ ტელეფონი "abcdefghi" → ველი ცარიელი (ასოები არ იწერება)');
    await pause(this.page); // 👀
    net.expectNone('არასწორი ტელეფონი');
  }

  /** New POS → შევსება → Cancel → POS არ შეიქმნა */
  async posCancelCreate() {
    const net = this.watchMutations(/branch\/create/);
    await this.openNewPos();
    const name = `autotest cancel ${Date.now()}`;
    await this.pos.name().fill(name);
    await this.pos.address().fill('ტესტის ქუჩა 1');
    await this.page.getByRole('button', { name: 'Cancel' }).click();
    await expect(this.pos.name()).toBeHidden();
    const [res] = await Promise.all([
      this.page.waitForResponse(r => r.url().includes('/branch/getAll') && new URL(r.url()).searchParams.get('searchText') === name),
      this.pos.search().fill(name),
    ]);
    expect((await res.json()).value.content, 'Cancel-ის შემდეგ POS არ უნდა ჩანდეს').toEqual([]);
    await pause(this.page); // 👀
    net.expectNone('Cancel');
    console.log(`⛔ New POS → Cancel → "${name}" არ შეიქმნა`);
  }

  /** Delete POS → Cancel → POS დარჩა (მერე ვშლით) */
  async posCancelDelete() {
    const page = this.page;
    const posHelper = new PosHelper(page);
    const { name, id, cleanup } = await posHelper.createSimple();
    try {
      const net = this.watchMutations(new RegExp(`/branch/${id}`));
      await this.pos.actionsBtn(name).click();
      await this.pos.menuItem('Delete POS').click();
      await expect(this.pos.deleteQuestion()).toBeVisible();
      await pause(page); // 👀
      await page.getByRole('button', { name: 'Cancel' }).click();
      await expect(this.pos.deleteQuestion()).toBeHidden();
      await expect(this.pos.row(name), 'Cancel-ის შემდეგ POS ისევ სიაშია').toContainText('Active');
      net.expectNone('Delete → Cancel');
      console.log(`⛔ Delete POS → Cancel → "${name}" ისევ სიაშია (Active)`);
    } finally {
      await cleanup();
    }
  }

  // ════════════════════════════ 💸 Send / Cash out / Add money ════════════════════════════

  /** Send (ქიფსი → ჰაბი): ცარიელი → "Required field" · ბალანსზე მეტი → "More than the balance holds" · დადასტურება არ ჩნდება */
  async sendInvalidAmount() {
    const net = this.watchMutations(/distributor-hub\/transfers/);
    const page = this.page;
    await page.goto(`${PORTAL}/move-money?action=send&from=wallet&currency=GEL`);
    await this.mm.combo('To').click();
    await page.getByRole('option', { name: /^Payout GEL balance/ }).click();
    const move = this.page.getByRole('main').getByRole('button', { name: /^Move/ });

    await move.click();
    await expect(this.error('Required field')).toBeVisible();
    await expect(page.getByText('Transfer confirmation')).toHaveCount(0);
    console.log('⛔ Send ცარიელი თანხით → "Required field"');

    await this.mm.amount().fill('999999');
    await move.click();
    await expect(this.error(/^More than the balance holds · available [\d.,]+ GEL$/)).toBeVisible();
    await expect(page.getByText('Transfer confirmation')).toHaveCount(0);
    console.log(`⛔ Send 999999 → "${await this.error(/More than the balance/).innerText()}"`);
    await pause(page); // 👀
    net.expectNone('Send არასწორი თანხით');
  }

  /** Cash out (IBAN) ბალანსზე მეტი → ღილაკი დაბლოკილია + "More than the balance holds" */
  async cashOutOverBalance() {
    const net = this.watchMutations(/wallet\/cash-out/);
    await this.page.goto(`${PORTAL}/move-money?action=send&from=wallet&currency=GEL&to=iban`);
    await this.mm.amount().fill('999999');
    await expect(this.error(/^More than the balance holds · available [\d.,]+ GEL$/)).toBeVisible();
    await expect(this.page.getByRole('main').getByRole('button', { name: /^Cash out/ })).toBeDisabled();
    await pause(this.page); // 👀
    net.expectNone('Cash out ბალანსზე მეტი');
    console.log(`⛔ Cash out 999999 → ღილაკი დაბლოკილია · "${await this.error(/More than the balance/).innerText()}"`);
  }

  /** Add money: ცარიელი / 0 → Continue to payment დაბლოკილია + "Enter an amount to continue." */
  async addMoneyInvalidAmount() {
    const net = this.watchMutations(/wallet\/add-money/);
    await this.page.goto(`${PORTAL}/move-money?action=add&currency=GEL`);
    for (const v of ['', '0']) {
      await this.mm.amount().fill(v);
      await expect(this.mm.submit('Continue to payment'), `Add money "${v}"`).toBeDisabled();
      await expect(this.page.getByText('Enter an amount to continue.')).toBeVisible();
      console.log(`⛔ Add money "${v || 'ცარიელი'}" → Continue to payment დაბლოკილია`);
    }
    await pause(this.page); // 👀
    net.expectNone('Add money არასწორი თანხით');
  }

  // ════════════════════════════ ↩️ Refund ════════════════════════════

  /** Transactions → Filters → Status → სიის პასუხი (ტრანზაქციები) */
  private async txByStatus(status: 'Collected' | 'Refunded') {
    const { t, page } = this;
    await t.open();
    await t.filtersBtn().click();
    await t.filtersClearAll().click();
    await t.filterOption(status).click();
    const [res] = await Promise.all([
      page.waitForResponse(r => r.url().includes('/generic-transaction/filter') && JSON.stringify(r.request().postDataJSON()?.statuses) === JSON.stringify([status.toUpperCase()])),
      t.filtersApply().click(),
    ]);
    return (await res.json()).value.transactionsPage.content as any[];
  }

  /**
   * Refund არსებულ ტრანზაქციაზე (ახალი გადახდის გარეშე):
   *   Collected, ჯერ დაუბრუნებელი ბარათით გადახდა → Refund 0 და Max-ზე მეტი → API-ს არ მიდის, თანხა არ ბრუნდება
   *   სრულად დაბრუნებული (Refunded) ტრანზაქცია → Refund ღილაკი არ ჩანს
   */
  async refundInvalidAmount() {
    const { t, page } = this;
    const net = this.watchMutations(/generic-transaction\/refund/);
    const tx = (await this.txByStatus('Collected')).find(x => x.paymentMethod === 'STANDARD' && x.refundedAmount === 0 && x.amount > 0);
    expect(tx, 'Collected ბარათით გადახდა, ჯერ დაუბრუნებელი').toBeTruthy();
    console.log(`🔎 ტრანზაქცია ${tx.id}: ${tx.amount} ${tx.currencyCode} · ${tx.status}`);

    for (const v of ['0', (tx.amount + 0.37).toFixed(2)]) {
      await t.openTx(tx.id);
      await t.drawerRefundBtn().click();
      await expect(t.refundMax()).toHaveText(`Refund amount (Max ${tx.amount.toFixed(2)} ${tx.currencyCode})`);
      await t.refundAmount().fill(v);
      await t.refundConfirm().click();
      await page.waitForTimeout(1_500);
      await expect(t.refundModal(), `Refund "${v}" → ფანჯარა არ უნდა დაიხუროს`).toBeVisible();
      await pause(page); // 👀
      console.log(`⛔ Refund "${v}" (Max ${tx.amount}) → არ გაიგზავნა`);
      await t.refundModal().getByRole('button', { name: 'Cancel' }).click();
    }
    net.expectNone('Refund არასწორი თანხით');

    // სრულად დაბრუნებული → Refund ღილაკი არ არის
    const refunded = (await this.txByStatus('Refunded'))[0];
    expect(refunded, 'Refunded ტრანზაქცია').toBeTruthy();
    await t.openTx(refunded.id);
    await expect(t.txDrawer()).toContainText('Refunded');
    await expect(t.drawerRefundBtn(), 'სრულად დაბრუნებულზე Refund ღილაკი არ უნდა იყოს').toHaveCount(0);
    await pause(page); // 👀
    console.log(`⛔ სრულად დაბრუნებული (tx ${refunded.id}) → Refund ღილაკი არ ჩანს`);
  }

  // ════════════════════════════ 🔄 Auto cash out ════════════════════════════

  /** სვიჩი + Daily → Cancel → არაფერი შეინახა (PUT არ წავიდა, refresh-ის შემდეგ იგივე) */
  async autoCashOutCancel() {
    const net = this.watchMutations(/wallet\/config/);
    const { config: before } = await this.d.open();
    await this.d.autoCashOutBtn().click();
    await this.d.autoCashOutSwitch().setChecked(!before.enabled);
    if (!before.enabled) await this.d.scheduleBtn('Daily').click();
    await pause(this.page); // 👀
    await this.d.autoCashOutModal().getByRole('button', { name: 'Cancel' }).click();
    await expect(this.d.autoCashOutModal()).toBeHidden();
    const { config: after } = await this.d.open();
    expect(after, 'Cancel-ის შემდეგ Auto cash out უცვლელია').toEqual(before);
    net.expectNone('Auto cash out → Cancel');
    console.log(`⛔ Auto cash out შეცვლა → Cancel → უცვლელია ${JSON.stringify(after)}`);
  }

  // ════════════════════════════ ➕ დამატებითი (გადახდის გარეშე) ════════════════════════════

  /** Send (ქიფსი → ჰაბი): 0 / 0.001 → "0.00" + "Amount must be greater than 0" · დადასტურება არ ჩნდება */
  async sendZeroAmount() {
    const net = this.watchMutations(/distributor-hub\/transfers/);
    const page = this.page;
    await page.goto(`${PORTAL}/move-money?action=send&from=wallet&currency=GEL`);
    await this.mm.combo('To').click();
    await page.getByRole('option', { name: /^Payout GEL balance/ }).click();
    for (const v of ['0', '0.001']) {
      await this.mm.amount().fill('');
      await this.mm.amount().pressSequentially(v);
      await page.getByRole('main').getByRole('button', { name: /^Move/ }).click();
      await expect(this.mm.amount(), `Send "${v}"`).toHaveValue('0.00');
      await expect(this.error('Amount must be greater than 0')).toBeVisible();
      await expect(page.getByText('Transfer confirmation')).toHaveCount(0);
      console.log(`⛔ Send "${v}" → "0.00" · "Amount must be greater than 0"`);
    }
    await pause(page); // 👀
    net.expectNone('Send 0 / 0.001');
  }

  /** Cash out (IBAN): ცარიელი / 0 → ღილაკი დაბლოკილია + "Enter an amount to continue." */
  async cashOutEmptyOrZero() {
    const net = this.watchMutations(/wallet\/cash-out/);
    await this.page.goto(`${PORTAL}/move-money?action=send&from=wallet&currency=GEL&to=iban`);
    for (const v of ['', '0']) {
      await this.mm.amount().fill(v);
      await expect(this.page.getByRole('main').getByRole('button', { name: /^Cash out/ }).first(), `Cash out "${v}"`).toBeDisabled();
      await expect(this.page.getByText('Enter an amount to continue.')).toBeVisible();
      console.log(`⛔ Cash out "${v || 'ცარიელი'}" → ღილაკი დაბლოკილია`);
    }
    await pause(this.page); // 👀
    net.expectNone('Cash out ცარიელი / 0');
  }

  /** ლინკის Edit: ცარიელი სახელი + თანხა 0 + წარსული თარიღი → 3 შეცდომა · Save changes არ იგზავნება */
  async linkEditInvalid() {
    const link = await new PaymentLinksHelper(this.page).ensureLink({ name: 'autotest negative edit', type: 'Multiple use', amount: 0.13 });
    const net = this.watchMutations(new RegExp(`merchant/product/${link.productId}`));
    await this.page.goto(`${PORTAL}/payment-links/update/${link.productId}`);
    await expect(this.links.name()).toHaveValue(link.name);
    await this.page.waitForLoadState('networkidle');
    await this.links.name().fill('');
    await this.links.amount().fill('0');
    await this.links.validTo().click();
    await this.page.keyboard.press('ControlOrMeta+a');
    await this.links.validTo().pressSequentially('01012020');
    await this.links.saveChangesBtn().click();
    for (const e of ['This field is mandatory', 'Amount must be greater than 0', "Date can't be in the past"]) await expect(this.error(e), e).toBeVisible();
    await expect(this.page).toHaveURL(/\/payment-links\/update\//);
    await pause(this.page); // 👀
    net.expectNone('Edit არასწორი მონაცემით');
    console.log('⛔ Edit: ცარიელი სახელი / 0 / 01-01-2020 → 3 შეცდომა, ლინკი არ შეიცვალა');
  }

  /** Transactions / Payouts: არარსებული ტექსტით ძებნა → 0 ტრანზაქცია + "No transactions …" */
  async searchNotFound() {
    const { t, page } = this;
    const text = 'zzz-nobody-999';
    await t.open();
    const [tx] = await Promise.all([
      page.waitForResponse(r => r.url().includes('/generic-transaction/filter') && r.request().postDataJSON()?.senderInfo === text),
      t.search().fill(text),
    ]);
    expect((await tx.json()).value.transactionsPage.totalElements, 'Transactions').toBe(0);
    await expect(page.getByText('No transactions found')).toBeVisible();
    await expect(t.txRows()).toHaveCount(0);
    console.log(`⛔ Transactions: ძებნა "${text}" → "No transactions found"`);
    await pause(page); // 👀

    const p = new PayoutsPage(page);
    await p.open();
    const [po] = await Promise.all([
      page.waitForResponse(r => r.url().includes('/distributor-hub/transactions/filter') && r.request().postDataJSON()?.search === text),
      p.search().fill(text),
    ]);
    expect((await po.json()).value.totalElements, 'Payouts').toBe(0);
    await expect(p.txRows()).toHaveCount(0);
    await expect(page.getByText(/^No transactions/).first()).toBeVisible();
    console.log(`⛔ Payouts: ძებნა "${text}" → ${await page.getByText(/^No transactions/).first().innerText()}`);
  }

  // ════════════════════════════ 💳 გადახდა — არასწორი ბარათი / OTP ════════════════════════════

  /** ლინკის ("autotest refund") გადახდის გვერდი → Bank card → ბანკის ფორმა (ecommerce.ufc.ge) */
  private async openBankForm() {
    const link = await new PaymentLinksHelper(this.page).ensureLink({ name: 'autotest refund', type: 'Multiple use', amount: 0.13 });
    const pay = await this.page.context().newPage();
    await pay.goto(payPageUrl(link.receiverId, link.productId));
    await new CardPaymentPage(pay).chooseBankCard();
    return pay;
  }

  /** ბანკის ფორმაზე შევსება → PAY */
  private async submitCard(pay: Page, card: { number: string; expiry: string; cvv: string }) {
    await pay.locator('#cardNumber').pressSequentially(card.number);
    await pay.locator('#cardExpirationDateCustom').pressSequentially(card.expiry);
    if (card.cvv) await pay.locator('#cvc2').pressSequentially(card.cvv);
    await pause(pay); // 👀
    await pay.locator('#payment-submit').click();
  }

  /** არასწორი ბარათის ნომერი (Luhn) → keepz: status=FAIL + "Transaction Failed" · OTP არ მოდის */
  async payInvalidCardNumber() {
    const pay = await this.openBankForm();
    const real = testCard('TBC');
    await this.submitCard(pay, { number: '4111111111111112', expiry: real.expiry, cvv: real.cvv });
    await pay.waitForURL(/web\.appdev\.keepz\.me\/pay\?status=FAIL/, { timeout: 60_000 });
    await expect(pay.getByText('Transaction Failed')).toBeVisible();
    await expect(pay.getByText('Payment was not completed, please try again.')).toBeVisible();
    await pause(pay); // 👀
    console.log('⛔ არასწორი ბარათის ნომერი → status=FAIL · "Transaction Failed" (OTP არ გაიგზავნა)');
    await pay.close();
  }

  /** ვადაგასული ბარათი / CVV-ის გარეშე → ბანკი არ ატარებს: OTP-ის გვერდი არ ჩნდება, წარმატება არ არის */
  async payExpiredOrNoCvv() {
    const real = testCard('TBC');
    for (const [label, card] of [
      ['ვადაგასული ბარათი (01/20)', { number: real.number, expiry: '0120', cvv: real.cvv }],
      ['CVV-ის გარეშე', { number: real.number, expiry: real.expiry, cvv: '' }],
    ] as const) {
      const pay = await this.openBankForm();
      await this.submitCard(pay, card);
      await pay.waitForTimeout(5_000);
      expect(pay.url(), `${label}: ბანკის გვერდზე რჩება`).toContain('ecommerce.ufc.ge');
      await expect(pay.locator('#Verification'), `${label}: OTP-ის გვერდი არ უნდა გამოჩნდეს`).toHaveCount(0);
      await expect(pay.locator('#cardNumber'), `${label}: ბარათის ფორმა ისევ ჩანს`).toBeVisible();
      console.log(`⛔ ${label} → გადახდა არ ჩატარდა (ბანკის ფორმა ისევ ღიაა, OTP არ გაიგზავნა)`);
      await pay.close();
    }
  }

  /** სწორი ბარათი, არასწორი OTP (000000) → "Code verification failed" · გადახდა არ სრულდება (⚠️ 1 SMS) */
  async payWrongOtp() {
    const pay = await this.openBankForm();
    const real = testCard('TBC');
    await this.submitCard(pay, real);
    await pay.locator('#Verification').waitFor({ timeout: 60_000 });
    await pay.fill('#Verification', '000000');
    await pay.click('[name="verify"]');
    await expect(pay.getByText(/Code verification failed\. Please try again\./)).toBeVisible({ timeout: 30_000 });
    await expect(pay.locator('#Verification'), 'OTP-ის გვერდზე რჩება').toBeVisible();
    expect(pay.url(), 'წარმატების გვერდზე არ გადავიდა').not.toMatch(/keepz\.me\/(success|standard-pending)/);
    await pause(pay); // 👀
    console.log('⛔ არასწორი OTP "000000" → "Code verification failed. Please try again." · გადახდა არ დასრულდა');
    await pay.close();
  }
}
