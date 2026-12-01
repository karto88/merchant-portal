import { expect, Locator, Page } from '@playwright/test';
import { PORTAL } from './PortalAuthPage';

/**
 * 🔗 Links (dev.portal.keepz.me/payment-links) — გადახდის ლინკები
 *   ტესტები: tests/refund.spec.ts · ლოგიკა: utils/RefundHelper.ts
 */
export class PaymentLinksPage {
  readonly main: Locator;
  constructor(readonly page: Page) {
    this.main = page.getByRole('main');
  }

  async open() {
    await this.page.goto(`${PORTAL}/payment-links`); // პირდაპირ (პატარა ფანჯარაში გვერდითი მენიუ დაკეცილია)
    await expect(this.page.getByRole('heading', { name: 'Links', level: 1 })).toBeVisible();
  }

  // ── New payment link ფორმა ──
  newLinkBtn() { return this.page.getByRole('button', { name: 'New payment link' }); }
  type(name: 'Single use' | 'Multiple use') { return this.page.getByRole('radio', { name }); }
  name() { return this.page.getByRole('textbox', { name: 'Payment name *' }); }
  branch() { return this.page.getByRole('combobox', { name: 'Branch' }); }
  amount() { return this.page.getByRole('textbox', { name: 'Amount *' }); }
  fee() { return this.page.getByRole('combobox', { name: 'Payment fee' }); }
  option(name: string) { return this.page.getByRole('option', { name, exact: true }); }
  createBtn() { return this.page.getByRole('button', { name: 'Create link' }); }
  createdPopup() { return this.page.getByRole('heading', { name: 'Payment link created' }); }
  changesSavedPopup() { return this.page.getByText('Changes saved', { exact: true }); }
  /** "Changes saved"-ის OK (უკან დეტალების dialog-იც იხსნება და popup aria-hidden ხდება → ტექსტით ვპოულობთ) */
  changesSavedOk() { return this.page.locator('button', { hasText: /^OK$/ }); }
  okBtn() { return this.page.getByRole('button', { name: 'OK' }); }

  // ── ბარათები: Total links / Active / Collected ──
  card(label: 'Total links' | 'Active' | 'Collected') {
    return this.main.getByRole('paragraph').filter({ hasText: new RegExp(`^${label}$`) }).first().locator('xpath=following::p[1]');
  }

  // ── ძებნა ──
  search() { return this.page.getByRole('textbox', { name: 'Search links' }); }
  pagination() { return this.page.getByText(/^\d+–\d+ of \d+$/); }

  // ── Edit columns ──
  editColumnsBtn() { return this.page.getByRole('button', { name: 'Edit columns' }); }
  columnCheckbox(name: string) { return this.page.getByRole('checkbox', { name, exact: true }); }
  resetColumns() { return this.page.getByText('Reset to default', { exact: true }); }
  /** სათაურები · includeHidden: მენიუ ღია რომაა, ცხრილი aria-hidden ხდება */
  headers() { return this.page.getByRole('columnheader', { includeHidden: true }).filter({ hasText: /\S/ }); }
  header(name: string) { return this.headers().filter({ hasText: new RegExp(`^${name}$`, 'i') }); }

  // ── Date Range (preset-ები: … / Last 1 Year) ──
  dateRangeBtn() { return this.page.getByRole('button', { name: /^Date Range/ }); }
  datePreset(name: 'Last 1 Year' | 'Last 6 Months' | 'Last 3 Months') { return this.page.getByRole('button', { name, exact: true }); }

  // ── Filters (Status / Amount) ──
  filtersBtn() { return this.page.getByRole('button', { name: /^Filters/ }); }
  private filtersModal() {
    return this.page.locator('div')
      .filter({ has: this.page.getByRole('heading', { name: 'Filters' }) })
      .filter({ has: this.page.getByRole('button', { name: /^Apply/ }) }).last();
  }
  filterStatus(name: LinkStatus) { return this.filtersModal().getByRole('button', { name, exact: true }); }
  minAmount() { return this.page.getByRole('textbox', { name: 'Min Amount' }); }
  maxAmount() { return this.page.getByRole('textbox', { name: 'Max Amount' }); }
  filtersClearAll() { return this.page.getByRole('button', { name: 'Clear all' }); }
  filtersApply() { return this.page.getByRole('button', { name: /^Apply/ }); }
  /** ცხრილის ზემოთ ფილტრის chip (მაგ. "Expired" / "Amount: 0.5 – 1") + Clear filters */
  filterChip(text: string) { return this.main.getByRole('button', { name: text, exact: true }); }
  clearFilters() { return this.main.getByText('Clear filters', { exact: true }).first(); }
  rows() { return this.main.getByRole('row').filter({ hasNot: this.page.getByRole('columnheader') }); }

  // ── სია ──
  row(linkName: string) { return this.page.getByRole('row').filter({ hasText: linkName }).first(); }
  /** Generate QR ფანჯარა: სათაური = ლინკის სახელი · QR · ლინკი · Download / Print */
  qrModal(linkName: string) {
    return this.page.locator('div')
      .filter({ has: this.page.getByRole('heading', { name: linkName, level: 2 }) })
      .filter({ has: this.page.getByRole('button', { name: 'Print' }) }).last();
  }
  actionsBtn(linkName: string) { return this.page.getByRole('button', { name: `Actions for ${linkName}` }).first(); }
  menuItem(name: 'Details' | 'Edit' | 'Generate QR' | 'Deactivate') { return this.page.getByRole('menuitem', { name }); }
  deactivateConfirm() { return this.page.getByRole('button', { name: 'Deactivate', exact: true }).last(); }
  copyBtn(linkName: string) { return this.page.getByRole('button', { name: `Copy link for ${linkName}` }).first(); }

  // ── Edit payment link → Additional fields (Label / Value / Show these fields to payer — თითო ველს თავისი) ──
  editBtn() { return this.details().getByRole('button', { name: 'Edit', exact: true }); }
  additionalFields() { return this.page.getByRole('checkbox', { name: 'Additional fields' }); }
  fieldLabel(i: number) { return this.page.getByRole('combobox', { name: 'Label *' }).nth(i); }
  fieldValue(i: number) { return this.page.getByRole('textbox', { name: 'Value *' }).nth(i); }
  fieldShow(i: number) { return this.page.getByRole('checkbox', { name: 'Show these fields to payer *' }).nth(i); }
  addFieldBtn() { return this.page.getByRole('button', { name: 'Add another field' }); }
  currency() { return this.page.getByRole('combobox', { name: /^(GEL|USD|EUR)$/ }); }
  validTo() { return this.page.getByRole('textbox', { name: 'Valid to' }); }
  saveChangesBtn() { return this.page.getByRole('button', { name: 'Save changes' }); }

  // ── ლინკის დეტალები (რიგზე დაკლიკებით → ?link=<id>) ──
  details() { return this.page.getByRole('dialog', { name: 'Payment link' }); }
  detailsValue(term: 'Type' | 'Branch' | 'Created' | 'Link ID') {
    return this.details().getByRole('term').filter({ hasText: new RegExp(`^${term}$`) }).locator('xpath=following-sibling::*[1]');
  }
}

/** keepz-ის გადახდის გვერდის პირდაპირი მისამართი (იგივე, სადაც მოკლე ლინკი მიდის) */
export const payPageUrl = (receiverId: string, productId: string) =>
  `https://web.appdev.keepz.me/pay?qrType=CUSTOM&receiverType=BRANCH&receiverId=${receiverId}&productId=${productId}&lng=en`;

/** Additional fields: ღილაკის სახელი → API-ს key */
export const LINK_FIELDS = {
  'Invoice Number': 'INVOICE_NUMBER_LABEL',
  'Order ID': 'ORDER_ID',
  'Contract ID': 'CONTRACT_ID',
  'Customer ID': 'CUSTOMER_ID',
} as const;
export type LinkField = keyof typeof LINK_FIELDS;

/** Links → Filters → Status: ღილაკი → API-ს states */
export const LINK_STATUSES = {
  New: 'NEW', Processing: 'PROCESSING', Paid: 'PAID', Active: 'ACTIVE', Expired: 'EXPIRED', Deactivated: 'DEACTIVATED',
} as const;
export type LinkStatus = keyof typeof LINK_STATUSES;

/** Links → Edit columns: default-ად ჩართული / დამალული (Link — მუდმივი) */
export const LINK_ACTIVE_COLUMNS = ['Amount', 'Type', 'Expires', 'Status'];
export const LINK_HIDDEN_COLUMNS = ['Created', 'Created by'];
