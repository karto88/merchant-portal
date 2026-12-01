import { expect, Locator, Page } from '@playwright/test';
import { PORTAL } from './PortalAuthPage';

/**
 * 🏪 POS (dev.portal.keepz.me/branches) — საბ-ბრენჩები
 *   ტესტები: tests/pos.spec.ts · ლოგიკა: utils/PosHelper.ts
 */
export class PosPage {
  readonly main: Locator;
  constructor(readonly page: Page) {
    this.main = page.getByRole('main');
  }

  async open() {
    await this.page.goto(`${PORTAL}/branches`);
    await expect(this.page.getByRole('heading', { name: 'POS', level: 1 })).toBeVisible();
  }

  // ── სია / ძებნა ──
  search() { return this.page.getByRole('textbox', { name: 'Search POS' }); }
  rows() { return this.main.getByRole('row').filter({ hasNot: this.page.getByRole('columnheader') }); }
  row(name: string) { return this.page.getByRole('row').filter({ has: this.page.getByText(name, { exact: true }) }); }
  // ── მონიშვნა → Download QR (ZIP) / Clear ──
  selectRow(name: string) { return this.page.getByRole('checkbox', { name: `Select ${name}`, exact: true }); }
  selectedBar() { return this.page.getByText(/^\d+ selected$/).first(); }
  downloadQrBtn() { return this.page.getByRole('button', { name: 'Download QR' }); }
  clearSelection() { return this.page.getByRole('button', { name: 'Clear', exact: true }); }
  actionsBtn(name: string) { return this.page.getByRole('button', { name: `Actions for ${name}`, exact: true }).first(); }
  menuItem(name: 'Details' | 'Transactions' | 'Show QR' | 'Deactivate POS' | 'Delete POS') { return this.page.getByRole('menuitem', { name }); }

  // ── New POS ფანჯარა ──
  newPosBtn() { return this.page.getByRole('button', { name: 'New POS' }); }
  name() { return this.page.getByRole('textbox', { name: /POS name/ }); }
  address() { return this.page.getByRole('textbox', { name: /Address/ }); }
  createBtn() { return this.page.getByRole('button', { name: 'Create POS' }); }
  dedicatedIban() { return this.page.getByRole('checkbox', { name: 'Dedicated IBAN' }); }
  iban() { return this.page.getByRole('combobox', { name: /IBAN/ }); }
  dedicatedPhone() { return this.page.getByRole('checkbox', { name: 'Dedicated phone number' }); }
  phone() { return this.page.getByRole('textbox', { name: /Phone number/ }); }
  option(name: string) { return this.page.getByRole('option', { name, exact: true }); }

  /** popup-ები ("POS created" / "POS deleted") — OK (popup aria-hidden შეიძლება იყოს → ტექსტით) */
  popup(title: 'POS created' | 'POS deleted' | 'QR codes downloaded') { return this.page.getByText(title, { exact: true }); }
  popupOk() { return this.page.locator('button', { hasText: /^OK$/ }); }

  // ── დეტალები ("POS terminal") ──
  details() { return this.page.getByRole('dialog', { name: 'POS terminal' }); }
  detailsValue(term: 'Settles into' | 'Phone number' | 'QR ID' | 'POS ID') {
    return this.details().getByRole('term').filter({ hasText: new RegExp(`^${term}$`) }).locator('xpath=following-sibling::*[1]');
  }

  // ── წაშლა ──
  deleteQuestion() { return this.page.getByRole('heading', { name: 'Are you sure you want to delete this POS?' }); }
  deleteConfirm() { return this.page.getByRole('button', { name: /^Delete/ }).last(); }
}

/** POS-ის QR გადახდის გვერდი (თანხას მყიდველი წერს — მხოლოდ მობილურზე) */
export const posPayUrl = (posId: string) =>
  `https://www.web.appdev.keepz.me/pay?qrType=DEFAULT&receiverType=BRANCH&receiverId=${posId}&lng=en`;
