import { expect, Locator, Page, Response } from '@playwright/test';
import { PORTAL } from './PortalAuthPage';

/**
 * 🏠 Dashboard (dev.portal.keepz.me/dashboard) — helper-ები და selector-ები
 *   ტესტები: tests/dashboard.spec.ts
 *   ყველა selector aria-ზეა (role + name) — კლასებზე არა, რომ დიზაინის ცვლილებამ არ გატეხოს
 */

export const CURRENCIES = ['GEL', 'EUR', 'USD'] as const;
export type Currency = (typeof CURRENCIES)[number];
export const SYMBOL: Record<Currency, string> = { GEL: '₾', EUR: '€', USD: '$' };

/** "₾1,234.56" / "−0.10 GEL" / "4.60" → რიცხვი */
export function parseAmount(text: string): number {
  const neg = /[−-]/.test(text);
  const n = parseFloat(text.replace(/[^\d.]/g, ''));
  return neg ? -n : n;
}

/** თარიღი YYYY-MM-DD (ლოკალური დროით — როგორც ფრონტი აგზავნის) */
export function ymd(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** პერიოდის მოსალოდნელი დიაპაზონი: N დღე დღევანდელის ჩათვლით + იგივე სიგრძის წინა პერიოდი */
export function periodRange(days: number, today = new Date()) {
  const shift = (n: number) => { const d = new Date(today); d.setDate(d.getDate() - n); return ymd(d); };
  return {
    startDate: shift(days - 1), endDate: shift(0),
    oldStartDate: shift(2 * days - 1), oldEndDate: shift(days),
  };
}

// Auto cash out — განრიგი: ღილაკი → API mode → აღწერის ტექსტი მოდალში
export type Schedule = 'Instant' | 'Daily' | 'Weekly' | 'Monthly';
export const SCHEDULE: Record<Schedule, { mode: string; text: string }> = {
  Instant: { mode: 'INSTANT', text: 'Settlements will be processed Instantly.' },
  Daily:   { mode: 'DAILY',   text: 'Settlements will be processed daily, at 0:00.' },
  Weekly:  { mode: 'WEEKLY',  text: 'Settlements will be processed weekly, every Monday at 0:00.' },
  Monthly: { mode: 'MONTHLY', text: 'Settlements will be processed monthly, on the first business day at 00:00.' },
};

export class DashboardPage {
  // ── რეგიონები ─────────────────────────────────────────────
  readonly totalBalance: Locator;
  readonly balances: Locator;
  readonly recentTx: Locator;
  readonly gettingPaid: Locator;

  constructor(readonly page: Page) {
    this.totalBalance = page.getByRole('region', { name: 'Total balance' });
    this.balances = page.getByRole('region', { name: 'Balances' });
    this.recentTx = page.getByRole('region', { name: 'Recent transactions' });
    this.gettingPaid = page.getByRole('region', { name: 'Getting paid' });
  }

  // ── API ───────────────────────────────────────────────────
  /** ელოდება API პასუხს, რომლის path შეიცავს `part`-ს */
  waitApi(part: string | RegExp, method = 'GET'): Promise<Response> {
    return this.page.waitForResponse(r =>
      r.request().method() === method &&
      (typeof part === 'string' ? r.url().includes(part) : part.test(r.url())));
  }

  /** dashboard-ის გახსნა + ყველა მთავარი API-ს პასუხის დაჭერა */
  async open(query = '') {
    // ჯერ ნავიგაცია (commit) → მერე ვიჭერთ API-ს: წინა გვერდის (მაგ. Done-ის შემდეგ) ძველი პასუხები აღარ მოხვდება
    await this.page.goto(`${PORTAL}/dashboard${query}`, { waitUntil: 'commit' });
    const [balances, config, cards, chart, productCards, tx] = await Promise.all([
      this.waitApi('/api/v1/wallet/balances'),
      this.waitApi('/api/v1/wallet/config'),
      this.waitApi('/api/v1/dashboard/cards'),
      this.waitApi('/api/v1/dashboard/chart'),
      this.waitApi('/api/v1/merchant/product/cards'),
      this.waitApi('/api/v1/generic-transaction/filter', 'POST'),
    ]);
    await expect(this.page.getByRole('heading', { name: 'Dashboard', level: 1 })).toBeVisible();
    return {
      responses: { balances, config, cards, chart, productCards, tx },
      balances: (await balances.json()).value as { currency: Currency; amount: number }[],
      config: (await config.json()).value as { enabled: boolean; cashOutMode: string },
      cards: (await cards.json()).value,
      productCards: (await productCards.json()).value,
      tx: (await tx.json()).value.transactionsPage.content as any[],
    };
  }

  // ── Total balance ─────────────────────────────────────────
  currencyRadio(c: Currency) { return this.totalBalance.getByRole('radio', { name: c, exact: true }); }
  totalAmount() { return this.totalBalance.getByRole('paragraph').first(); }
  action(name: 'Add money' | 'Cash out' | 'Send') { return this.totalBalance.getByRole('link', { name, exact: true }); }
  autoCashOutBtn() { return this.totalBalance.getByRole('button', { name: 'Auto cash out' }); }

  async selectCurrency(c: Currency) {
    await this.currencyRadio(c).click();
    await expect(this.currencyRadio(c)).toHaveAttribute('aria-checked', 'true');
  }

  // ── Balances ──────────────────────────────────────────────
  balanceRow(c: Currency) { return this.balances.getByRole('link', { name: new RegExp(`Pay-in ${c} balance`) }); }
  balanceMenuBtn(c: Currency) { return this.page.getByRole('button', { name: `Actions for Pay-in ${c} balance` }); }
  async rowAmount(c: Currency) { return parseAmount(await this.balanceRow(c).locator('> span').last().innerText()); }

  // ── Auto cash out modal (role=dialog არ აქვს — ფორმით ვპოულობთ) ──
  autoCashOutModal() { return this.page.locator('form').filter({ has: this.page.getByRole('heading', { name: 'Auto cash out' }) }); }
  scheduleBtn(name: Schedule) { return this.autoCashOutModal().getByRole('button', { name, exact: true }); }
  scheduleText() { return this.autoCashOutModal().getByText(/^Settlements will be processed/); }
  autoCashOutSave() { return this.autoCashOutModal().getByRole('button', { name: 'Save' }); }
  /** Enable auto cash out სვიჩი: ჩართული = სტანდარტული ფლოუ · გამორთული = ბალანსის ფლოუ */
  autoCashOutSwitch() { return this.autoCashOutModal().getByRole('switch'); }

  // ── Recent transactions ───────────────────────────────────
  txRows() { return this.recentTx.locator('a[href*="tx="]'); }

  // ── Getting paid ──────────────────────────────────────────
  periodRadio(name: '7 days' | '30 days' | '90 days' | 'Custom') { return this.gettingPaid.getByRole('radio', { name, exact: true }); }
  /** მეტრიკის მნიშვნელობა სათაურის მიხედვით (Payments / Rating) — სათაურის შემდეგ div-ში მდგომი <p> */
  metric(label: 'Payments' | 'Rating') {
    return this.gettingPaid.getByRole('paragraph').filter({ hasText: new RegExp(`^${label}$`) })
      .locator('xpath=following-sibling::div[1]//p');
  }
  incomeLabel() { return this.gettingPaid.getByText(/^Income ·/); }
  incomeValue() { return this.incomeLabel().locator('xpath=following-sibling::div[1]//p'); }
  granularityBtn() { return this.gettingPaid.getByRole('button', { name: /^(Daily|Weekly|Monthly|Yearly)$/ }); }
}

// ── Move money (Add money / Cash out / Send-ის სამიზნე გვერდი) ──
export class MoveMoneyPage {
  constructor(readonly page: Page) {}
  heading() { return this.page.getByRole('heading', { name: 'Move money', level: 1 }); }
  tab(name: 'Add money' | 'Send') { return this.page.getByRole('tab', { name: new RegExp(`^${name}`) }); }
  combo(name: 'From' | 'To') { return this.page.getByRole('combobox', { name: new RegExp(`^${name}`) }); }
  amount() { return this.page.getByRole('textbox', { name: 'Amount' }); }
  submit(name: 'Continue to payment' | 'Cash out' | 'Send') { return this.page.getByRole('main').getByRole('button', { name, exact: true }); }
}

// ── 💳 ბარათით გადახდა (Add money → web.appdev.keepz.me/pay → ecommerce.ufc.ge) ──
//   იგივე flow, რაც payments/DEV AddMoneyHelper.payWithCard-ში: ბარათი → PAY → OTP მეილიდან → Verify
//   ბარათი და Gmail .env-დანაა: CARD_TBC_NUMBER / _EXPIRY / _CVV, GMAIL_USER / GMAIL_APP_PASSWORD
export type CardBank = 'TBC' | 'BOG';

export function testCard(bank: CardBank) {
  const read = (f: 'NUMBER' | 'EXPIRY' | 'CVV') => {
    const v = process.env[`CARD_${bank}_${f}`];
    if (!v) throw new Error(`CARD_${bank}_${f} არ არის .env-ში`);
    return v;
  };
  return { number: read('NUMBER'), expiry: read('EXPIRY'), cvv: read('CVV') };
}

export class CardPaymentPage {
  constructor(readonly page: Page) {}

  /** keepz-ის გადახდის გვერდზე "Bank card" → ბანკის ფორმა (ecommerce.ufc.ge) */
  async chooseBankCard() {
    const btn = this.page.getByText('Bank card', { exact: true });
    await btn.waitFor();
    await this.page.waitForTimeout(1500); // გვერდის API-ები (commission / convert) დასრულდეს
    await btn.click();
    await this.page.waitForURL(/ecommerce\.ufc\.ge/, { timeout: 30_000 });
    await this.page.waitForLoadState('networkidle');
  }

  /** ბარათის შევსება → PAY → OTP (Gmail) → Verify */
  async payWithCard(bank: CardBank, gmail: { getLatestOTP(t?: number, from?: string, bank?: any): Promise<string> }) {
    const card = testCard(bank);
    const p = this.page;
    await p.locator('#cardNumber').fill(card.number);
    await p.locator('#cardExpirationDateCustom').fill(card.expiry);
    await p.locator('#cvc2').fill(card.cvv);
    await p.locator('#payment-submit').click();
    await p.waitForLoadState('networkidle');

    const otp = await gmail.getLatestOTP(60, undefined, bank);
    console.log(`✅ OTP მეილიდან: ${otp}`);
    if (bank === 'TBC') {
      await p.fill('#Verification', otp);
      await p.click('[name="verify"]');
    } else {
      await p.fill('input[name="code"]', otp);
      await p.click('[name="verify"]:not([aria-hidden="true"])');
    }
  }
}

// ── 💸 Payouts გვერდი (/payouts) — Payout (ჰაბის) ბალანსები ──
/** Payouts → Filters: ღილაკი → API-ში რა იგზავნება → პასუხის ველი → ცხრილის რიგში რა უნდა ეწეროს */
export type FilterGroup = 'Direction' | 'Type' | 'Currency';
export const PAYOUT_FILTERS: Record<FilterGroup, { name: string; value: string; row: RegExp }[]> = {
  Direction: [
    { name: 'Incoming', value: 'INCOMING', row: /\+[\d.,]+ [A-Z]{3}$/ },
    { name: 'Outgoing', value: 'OUTGOING', row: /−[\d.,]+ [A-Z]{3}$/ },
  ],
  Type: [
    { name: 'Internal transfer', value: 'INTERNAL_TRANSFER', row: /Internal transfer/ },
    { name: 'External transfer', value: 'EXTERNAL_TRANSFER', row: /External transfer/ },
    { name: 'Balance top-up', value: 'BALANCE_TOP_UP', row: /(?<!Pay-in balance )Balance top-up/ },
    { name: 'Pay-in balance top-up', value: 'KEEPZ_BALANCE_TOP_UP', row: /Pay-in balance top-up/ },
  ],
  Currency: ['GEL', 'USD', 'EUR', 'GBP'].map(c => ({ name: c, value: c, row: new RegExp(` ${c}$`) })),
};

export class PayoutsPage {
  readonly balances: Locator;
  constructor(readonly page: Page) {
    this.balances = page.getByRole('region', { name: 'Payout balances' });
  }
  async open() {
    await this.page.goto(`${PORTAL}/payouts`);
    await expect(this.page.getByRole('heading', { name: 'Payouts', level: 1 })).toBeVisible();
    await expect(this.balanceCard('GEL')).toBeVisible();
  }
  /** ბარათი "Send · GEL · ₾89.18" — დაჭერით იხსნება Send ამ ბალანსიდან */
  balanceCard(c: Currency) { return this.balances.getByRole('link', { name: new RegExp(`^Send · ${c} · `) }); }
  async balance(c: Currency) { return parseAmount(await this.balanceCard(c).locator('xpath=.').innerText().then(t => t.replace(c, ''))); }

  // ── ტრანზაქციები: ცხრილი / ძებნა / Clear filters / დეტალები (Outgoing) ──
  txRows() { return this.page.getByRole('main').getByRole('row').filter({ hasNot: this.page.getByRole('columnheader') }); }
  pagination() { return this.page.getByText(/^\d+–\d+ of \d+$/); }
  search() { return this.page.getByPlaceholder('Search by name, IBAN or ID'); }
  /** ზედა "Clear filters" (ცარიელ შედეგზე ცხრილშიც ჩნდება მეორე — ვიღებთ პირველს) */
  clearFilters() { return this.page.getByText('Clear filters', { exact: true }).first(); }
  txDrawer() { return this.page.getByRole('dialog'); }
  // ── Filters მოდალი (Direction / Type / Currency) ──
  filtersBtn() { return this.page.getByRole('button', { name: /^Filters/ }); }
  filterOption(group: FilterGroup, name: string) { return this.page.getByRole('group', { name: group }).getByRole('button', { name, exact: true }); }
  filtersClearAll() { return this.page.getByRole('button', { name: 'Clear all' }); }
  filtersApply() { return this.page.getByRole('button', { name: /^Apply/ }); }
  noTransactions() { return this.page.getByText('No transactions match'); }
  /** დეტალების ფანჯრიდან "Transaction ID" */
  async drawerTxId() {
    await expect(this.txDrawer()).toContainText(/Transaction ID\s*\d+/); // დეტალები API-დან იტვირთება — ვიცდით
    return (await this.txDrawer().innerText()).match(/Transaction ID\s*(\d+)/)![1];
  }
}

// ── Move money → Send: Transfer confirmation / Money moved ──
export class TransferDialogs {
  constructor(readonly page: Page) {}
  moveBtn() { return this.page.getByRole('main').getByRole('button', { name: /^Move/ }); }
  confirmDialog() { return this.page.getByText('Transfer confirmation').locator('xpath=ancestor::*[3]'); }
  confirmBtn() { return this.page.getByRole('button', { name: 'Confirm' }); }
  successHeading() { return this.page.getByRole('heading', { name: 'Money moved' }); }
  doneBtn() { return this.page.getByRole('button', { name: 'Done' }); }
  // IBAN-ზე გატანა (Cash out)
  ibanOption(name: string) { return this.page.getByRole('option', { name: new RegExp(`^${name}`) }); }
  cashOutBtn() { return this.page.getByRole('main').getByRole('button', { name: /^Cash out [0-9]/ }); }
  cashedOutText() { return this.page.getByText('Cashed out', { exact: true }); }
}
