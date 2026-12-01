import { expect, Locator, Page } from '@playwright/test';
import { PORTAL } from './PortalAuthPage';

/**
 * 🔁 Transactions (dev.portal.keepz.me/transactions) — selector-ები
 *   ტესტები: tests/transactions.spec.ts · ლოგიკა: utils/TransactionsHelper.ts
 */

/** Filters → ღილაკი → API-ში რა იგზავნება (statuses / paymentMethods) → ცხრილის რიგში რა წერია */
export type TxFilterGroup = 'Status' | 'Payment Method';
export const TX_FILTERS: Record<TxFilterGroup, { name: string; value: string; row: string }[]> = {
  Status: [
    { name: 'Success', value: 'SUCCESS', row: 'Success' },
    { name: 'Pending', value: 'PENDING', row: 'Pending' },
    { name: 'Collected', value: 'COLLECTED', row: 'Collected' },
    { name: 'Refunded', value: 'REFUNDED', row: 'Refunded' },
    { name: 'Partially Refunded', value: 'PARTIALLY_REFUNDED', row: 'Partially Refunded' },
  ],
  'Payment Method': [
    { name: 'Card', value: 'STANDARD', row: 'Card' },
    { name: 'Apple pay', value: 'APPLE_PAY', row: 'Apple pay' },
    { name: 'Google pay', value: 'GOOGLE_PAY', row: 'Google pay' },
    { name: 'Open Banking', value: 'OB', row: 'Open Banking' },
    { name: 'BNPL', value: 'INSTALLMENT', row: 'BNPL' },
    { name: 'Crypto', value: 'CRYPTO', row: 'Crypto' },
    { name: 'Wallet', value: 'WALLET', row: 'Wallet' },
  ],
};

/** Edit columns — default-ად ჩართული და დამალული სვეტები */
export const ACTIVE_COLUMNS = ['Account', 'Payment Method', 'Status', 'Date and time', 'Amount'];
export const HIDDEN_COLUMNS = ['Operation type', 'Transaction Type', 'ID', 'Description', 'Refund Amount', 'POS terminal'];

export class TransactionsPage {
  readonly main: Locator;
  constructor(readonly page: Page) {
    this.main = page.getByRole('main');
  }

  async open() {
    await this.page.goto(`${PORTAL}/transactions`);
    await expect(this.page.getByRole('heading', { name: 'Transactions', level: 1 })).toBeVisible();
  }

  // ── ცხრილი ──
  txRows() { return this.main.getByRole('row').filter({ hasNot: this.page.getByRole('columnheader') }); }
  /** სვეტების სათაურები · includeHidden: Edit columns მენიუ ღია რომაა, ცხრილი aria-hidden ხდება */
  headers() { return this.page.getByRole('columnheader', { includeHidden: true }); }
  header(name: string) { return this.headers().filter({ hasText: new RegExp(`^${name}$`, 'i') }); }
  /** პირველი რიგი, როცა Edit columns მენიუ ღიაა (ცხრილი aria-hidden-ია) */
  firstRowBehindMenu() { return this.page.getByRole('row', { includeHidden: true }).filter({ hasNot: this.page.getByRole('columnheader', { includeHidden: true }) }).first(); }
  pagination() { return this.page.getByText(/^\d+–\d+ of \d+$/); }
  noTransactions() { return this.main.getByText(/No transactions/i).first(); }

  // ── ძებნა / Clear filters / დეტალები ──
  search() { return this.page.getByPlaceholder('Search by sender or recipient'); }
  clearFilters() { return this.page.getByText('Clear filters', { exact: true }).first(); }
  txDrawer() { return this.page.getByRole('dialog'); }
  async drawerTxId() {
    await expect(this.txDrawer()).toContainText(/Transaction ID\s*\d+/); // დეტალები იტვირთება — ვიცდით
    return (await this.txDrawer().innerText()).match(/Transaction ID\s*(\d+)/)![1];
  }

  // ── Edit columns ──
  editColumnsBtn() { return this.page.getByRole('button', { name: 'Edit columns' }); }
  columnCheckbox(name: string) { return this.page.getByRole('checkbox', { name, exact: true }); }
  resetColumns() { return this.page.getByText('Reset to default', { exact: true }); }

  // ── Date Range (კალენდარი + preset-ები: Today / This Month / … / Last 1 Year) ──
  dateRangeBtn() { return this.page.getByRole('button', { name: /^Date Range/ }); }
  datePreset(name: 'Today' | 'This Month' | 'Last Month' | 'Last 3 Months' | 'Last 6 Months' | 'Last 9 Months' | 'Last 1 Year') {
    return this.page.getByRole('button', { name, exact: true });
  }
  periodSummary() { return this.page.getByText(/transactions over \d+ days/); }

  // ── Filters მოდალი ──
  filtersBtn() { return this.page.getByRole('button', { name: /^Filters( ·|$)/ }); }
  private filtersModal() {
    return this.page.locator('div')
      .filter({ has: this.page.getByRole('heading', { name: 'Filters' }) })
      .filter({ has: this.page.getByRole('button', { name: /^Apply/ }) }).last();
  }
  filterOption(name: string) { return this.filtersModal().getByRole('button', { name, exact: true }); }
  /** POS terminal (ბრენჩი) — ველი ძებნით: ვწერთ სახელს → ვირჩევთ სიიდან */
  posTerminal() { return this.page.getByRole('combobox', { name: /POS terminal/ }); }
  filterChip(name: string) { return this.main.getByRole('button', { name, exact: true }); }
  filtersClearAll() { return this.page.getByRole('button', { name: 'Clear all' }); }
  filtersApply() { return this.page.getByRole('button', { name: /^Apply/ }); }

  // ── Refund (ტრანზაქციის დეტალებიდან) ──
  async openTx(id: number) {
    await this.page.goto(`${PORTAL}/transactions?tx=${id}`);
    await expect(this.txDrawer()).toContainText(String(id));
  }
  drawerInvoiceBtn() { return this.txDrawer().getByRole('button', { name: 'Download invoice' }); }
  drawerRefundBtn() { return this.txDrawer().getByRole('button', { name: 'Refund', exact: true }); }
  /** Refund ფანჯარა: "Refund amount (Max 0.13 GEL)" + თანხა + Cancel / Refund */
  refundModal() {
    return this.page.locator('div')
      .filter({ has: this.page.getByText(/^Refund amount \(Max/) })
      .filter({ has: this.page.getByRole('button', { name: 'Cancel' }) }).last();
  }
  refundMax() { return this.page.getByText(/^Refund amount \(Max/); }
  refundAmount() { return this.refundModal().getByRole('textbox'); }
  refundConfirm() { return this.refundModal().getByRole('button', { name: 'Refund', exact: true }); }
}
