import { devices, expect, Page } from '@playwright/test';
import { CardBank, CardPaymentPage } from '../pages/DashboardPage';
import { PosPage, posPayUrl } from '../pages/PosPage';
import { GmailHelper } from './GmailHelper';
import { pause } from './pause';

const LIST_API = '/api/v1/branch/getAll';

/**
 * 🏪 POS — შექმნა და წაშლა
 *   ტესტები: tests/pos.spec.ts · selector-ები: pages/PosPage.ts
 *
 *   1. სულ რამდენი POS-ია (სია)
 *   2. New POS → სახელი + მისამართი → Create POS → API (201, ACTIVE, QR ID) → "POS created" → OK
 *   3. სიაში: სულ +1 · ძებნით: სახელი, მისამართი, QR ID, Active
 *   4. Details: სახელი, მისამართი, Active, Settles into (IBAN), QR ID, POS ID, ტრანზაქციები არ აქვს
 *   5. Delete POS → "Are you sure…" → Delete → API → "POS deleted" → ძებნით აღარ ჩანს · სულ ისევ იგივე
 */
export class PosHelper {
  private pos: PosPage;

  constructor(private page: Page) {
    this.pos = new PosPage(page);
  }

  /** POS გვერდი + სულ რამდენია (სიის API) */
  private async openAndCount() {
    await this.page.goto('about:blank');
    const [res] = await Promise.all([this.page.waitForResponse(r => r.url().includes(LIST_API) && r.url().includes('pageSize=10')), this.pos.open()]);
    return (await res.json()).value.totalElements as number;
  }

  /** ძებნა სახელით → სიის პასუხი */
  private async searchFor(text: string) {
    const [res] = await Promise.all([
      this.page.waitForResponse(r => r.url().includes(LIST_API) && new URL(r.url()).searchParams.get('searchText') === text),
      this.pos.search().fill(text),
    ]);
    return (await res.json()).value.content as any[];
  }

  async createAndDelete() {
    const { pos, page } = this;
    const name = `autotest pos ${Date.now()}`;
    const address = 'ტესტის ქუჩა 1';

    // 1️⃣ სულ რამდენია
    const before = await this.openAndCount();
    console.log(`🏪 POS-ები: სულ ${before}`);

    // 2️⃣ New POS → Create POS
    await pos.newPosBtn().click();
    await pos.name().fill(name);
    await pos.address().fill(address);
    await pause(page); // 👀
    const [res] = await Promise.all([
      page.waitForResponse(r => r.url().includes('/api/v1/branch/create') && r.request().method() === 'POST'),
      pos.createBtn().click(),
    ]);
    expect(res.status(), 'Create POS API').toBe(201);
    expect(res.request().postDataJSON(), 'Create POS request').toMatchObject({ name, address, dedicatedQrCode: false, sms: false, ibanId: null });
    const created = (await res.json()).value[0];
    expect(created, 'შექმნილი POS').toMatchObject({ name, address, status: 'ACTIVE', isMaster: false });
    expect(created.qrCode, 'QR ID').toBeGreaterThan(0);
    const { databaseId: id, qrCode, iban } = created; // temporaryPassword-ს არ ვლოგავთ
    await expect(pos.popup('POS created')).toBeVisible();
    console.log(`✅ შეიქმნა "${name}" · QR ID ${qrCode} · IBAN ${iban}`);
    await pause(page); // 👀
    await pos.popupOk().click();
    await expect(pos.popup('POS created')).toBeHidden();

    // 3️⃣ სიაში: სულ +1 · ძებნით — სახელი / მისამართი / QR ID / Active
    expect(await this.openAndCount(), 'სულ POS-ები +1').toBe(before + 1);
    const found = await this.searchFor(name);
    expect(found.map(x => x.id), `ძებნა "${name}"`).toEqual([id]);
    await expect(pos.rows()).toHaveCount(1);
    for (const text of [name, address, String(qrCode), 'Active']) await expect(pos.row(name)).toContainText(text);
    console.log(`📋 სიაში: ${(await pos.row(name).innerText()).replace(/\s+/g, ' ').trim()}`);
    await pause(page); // 👀

    // 4️⃣ Details
    await pos.actionsBtn(name).click();
    await pos.menuItem('Details').click();
    await expect(page).toHaveURL(new RegExp(`pos=${id}`));
    await expect(pos.details()).toBeVisible();
    await expect(pos.details().getByRole('heading', { name, level: 3 })).toBeVisible();
    await expect(pos.details()).toContainText(address);
    await expect(pos.details()).toContainText('Active');
    await expect(pos.detailsValue('Settles into')).toHaveText(iban);
    await expect(pos.detailsValue('QR ID')).toContainText(String(qrCode));
    await expect(pos.detailsValue('POS ID')).toContainText(id);
    await expect(pos.details()).toContainText('No payments through this POS');
    console.log(`🔎 Details: Settles into ${iban} · QR ID ${qrCode} · POS ID ${id}`);
    await pause(page); // 👀
    await page.keyboard.press('Escape');
    await expect(pos.details()).toBeHidden();

    // 5️⃣ Delete POS
    await pos.actionsBtn(name).click();
    await pos.menuItem('Delete POS').click();
    await expect(pos.deleteQuestion()).toBeVisible();
    await pause(page); // 👀
    const [del] = await Promise.all([
      page.waitForResponse(r => r.url().includes(`/api/v1/branch/${id}`) && r.request().method() === 'DELETE'),
      pos.deleteConfirm().click(),
    ]);
    expect(del.status(), 'Delete POS API').toBe(200);
    await expect(pos.popup('POS deleted')).toBeVisible();
    await pause(page); // 👀
    await pos.popupOk().click();

    // წაშლილი აღარ ჩანს · სულ ისევ იგივე
    expect(await this.openAndCount(), 'წაშლის შემდეგ სულ ისევ იგივე').toBe(before);
    expect(await this.searchFor(name), `"${name}" ძებნით აღარ უნდა ჩანდეს`).toEqual([]);
    await expect(pos.rows()).toHaveCount(0);
    console.log(`🗑️ "${name}" წაიშალა → სულ ${before}`);
  }

  /** 💳 POS-ის QR გვერდი (მობილური) → თანხა → Bank card → ბარათი → OTP → genericId */
  private async payToPos(posId: string, amount: number, card: CardBank) {
    const gmail = new GmailHelper(process.env.GMAIL_USER!, process.env.GMAIL_APP_PASSWORD!);
    await gmail.deleteOldOTPEmails();
    const mobile = await this.page.context().browser()!.newContext({ ...devices['iPhone 13'] });
    const pay = await mobile.newPage();
    try {
      await pay.goto(posPayUrl(posId));
      await pay.locator('#amount').fill(String(amount));
      await expect(pay.locator('#amount')).toHaveValue(String(amount));
      await pause(pay); // 👀
      const cp = new CardPaymentPage(pay);
      await cp.chooseBankCard();
      await cp.payWithCard(card, gmail);
      await pay.waitForURL(/web\.appdev\.keepz\.me\/(success|standard-pending|payment-failed)|status=FAIL/, { timeout: 90_000 });
      const result = new URL(pay.url());
      expect(pay.url(), `გადახდა ჩავარდა: statusCode ${result.searchParams.get('statusCode')}`).not.toMatch(/payment-failed|status=FAIL/);
      console.log(`💳 გადახდა POS-ზე: ${result.searchParams.get('amount')} ${result.searchParams.get('currency')} (${card}) ✅`);
      return result.searchParams.get('genericId')!;
    } finally {
      await mobile.close();
    }
  }

  /**
   * 🏪 POS სრული ფლოუ: შექმნა (მისამართი + Dedicated IBAN + Dedicated phone) → Details →
   *   POS-ზე გადახდა ბარათით → ტრანზაქცია ამ POS-ზე და არჩეულ IBAN-ზე → Delete POS
   */
  async createPayAndDelete(config: { iban: string; amount: number; card: CardBank }) {
    const { pos, page } = this;
    const { iban, amount, card } = config;
    const name = `autotest pos ${Date.now()}`;
    const address = 'ტესტის ქუჩა 1';
    const phone = `5${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`; // 5XXXXXXXX

    // 1️⃣ New POS: სახელი · მისამართი · Dedicated IBAN · Dedicated phone (SMS გამორთული)
    const before = await this.openAndCount();
    await pos.newPosBtn().click();
    await pos.name().fill(name);
    await pos.address().fill(address);
    await pos.dedicatedIban().check();
    await pos.iban().click();
    await pos.option(iban).click();
    await expect(pos.iban()).toHaveValue(iban);
    await pos.dedicatedPhone().check();
    await pos.phone().fill(phone);
    await pause(page); // 👀
    const [res] = await Promise.all([
      page.waitForResponse(r => r.url().includes('/api/v1/branch/create') && r.request().method() === 'POST'),
      pos.createBtn().click(),
    ]);
    const sent = res.request().postDataJSON();
    expect(res.status(), `Create POS API: ${JSON.stringify(sent)}`).toBe(201);
    expect(sent, 'Create POS request').toMatchObject({ name, address, sms: false, dedicatedQrCode: false });
    expect(sent.ibanId, 'Dedicated IBAN → ibanId').toBeTruthy();
    expect(JSON.stringify(sent.phoneNumberDetails), 'Dedicated phone').toContain(phone);
    const created = (await res.json()).value[0];
    expect(created, 'შექმნილი POS').toMatchObject({ name, address, status: 'ACTIVE', iban, isMaster: false });
    expect(created.contactPhone, 'POS-ის ტელეფონი').toBe(`995${phone}`);
    const { databaseId: id, qrCode } = created; // temporaryPassword-ს არ ვლოგავთ
    const authHeaders = Object.fromEntries(Object.entries(await res.request().allHeaders()).filter(([k]) => !k.startsWith(':') && k !== 'content-type' && k !== 'content-length'));
    let deleted = false;
    try {
    await expect(pos.popup('POS created')).toBeVisible();
    await pos.popupOk().click();
    console.log(`✅ შეიქმნა "${name}" · QR ID ${qrCode} · IBAN ${iban} · ტელ. +995 ${phone}`);
    expect(await this.openAndCount(), 'სულ POS-ები +1').toBe(before + 1);

    // 2️⃣ Details: IBAN / ტელეფონი
    await this.searchFor(name);
    await pos.actionsBtn(name).click();
    await pos.menuItem('Details').click();
    await expect(pos.detailsValue('Settles into')).toHaveText(iban);
    await expect(pos.detailsValue('Phone number')).toHaveText(`+995 ${phone}`);
    await expect(pos.detailsValue('QR ID')).toContainText(String(qrCode));
    console.log(`🔎 Details: Settles into ${iban} · Phone +995 ${phone}`);
    await pause(page); // 👀
    await page.keyboard.press('Escape');

    // 3️⃣ გადახდა POS-ზე
    const genericId = await this.payToPos(id, amount, card);

    // 4️⃣ ტრანზაქცია: ამ POS-ზე · არჩეულ IBAN-ზე · Details → Latest payments
    let tx: any;
    await expect(async () => {
      await this.page.goto('about:blank');
      await this.pos.open();
      await this.searchFor(name);
      await pos.actionsBtn(name).click();
      const [txRes] = await Promise.all([
        page.waitForResponse(r => r.url().includes('/generic-transaction/filter') && JSON.stringify(r.request().postDataJSON()?.branchId) === JSON.stringify([id])),
        pos.menuItem('Details').click(),
      ]);
      tx = (await txRes.json()).value.transactionsPage.content.find((x: any) => x.uuid === genericId);
      expect(tx, 'გადახდა POS-ის Latest payments-ში').toBeTruthy();
    }).toPass({ timeout: 60_000, intervals: [5_000] });
    expect(tx.receiverUserId, 'მიმღები = ეს POS').toBe(id);
    expect(tx.initialAmount, 'თანხა').toBe(amount);
    expect(tx.receivedOnIban, 'თანხა წავიდა არჩეულ IBAN-ზე').toBe(iban);
    // სტანდარტული ფლოუ (Dedicated IBAN): თანხა IBAN-ზე გადაირიცხება → PENDING, სანამ ბანკი დაადასტურებს
    expect(['SUCCESS', 'COLLECTED', 'PENDING'], `სტატუსი ${tx.status}`).toContain(tx.status);
    if (tx.status === 'PENDING') console.log('⏳ სტატუსი PENDING — IBAN-ზე გადარიცხვა ბანკის დადასტურებას ელოდება');
    await expect(pos.details()).not.toContainText('No payments through this POS');
    await expect(pos.details()).toContainText(`${amount.toFixed(2)}`);
    console.log(`🧾 ტრანზაქცია ${tx.id}: ${tx.initialAmount} ${tx.currencyCode} → ${tx.recipientInfo} · IBAN ${tx.receivedOnIban} · ${tx.status}`);
    await pause(page); // 👀
    await page.keyboard.press('Escape');

    // 5️⃣ Delete POS
    await pos.actionsBtn(name).click();
    await pos.menuItem('Delete POS').click();
    await expect(pos.deleteQuestion()).toBeVisible();
    await pause(page); // 👀
    const [del] = await Promise.all([
      page.waitForResponse(r => r.url().includes(`/api/v1/branch/${id}`) && r.request().method() === 'DELETE'),
      pos.deleteConfirm().click(),
    ]);
    expect(del.status(), `Delete POS API: ${await del.text()}`).toBe(200);
    await expect(pos.popup('POS deleted')).toBeVisible();
    await pos.popupOk().click();
    expect(await this.openAndCount(), 'წაშლის შემდეგ სულ ისევ იგივე').toBe(before);
    deleted = true;
    expect(await this.searchFor(name), `"${name}" ძებნით აღარ უნდა ჩანდეს`).toEqual([]);
    console.log(`🗑️ "${name}" წაიშალა → სულ ${before}`);
    } finally {
      // ტესტი შუაში თუ ჩავარდა — POS მაინც წაიშალოს (dev-ზე არ დარჩეს)
      if (!deleted) {
        const r = await page.request.delete(new URL(res.url()).origin + `/api/v1/branch/${id}`, { headers: authHeaders }).catch(() => null);
        console.log(`🧹 გასუფთავება: "${name}" წაიშალა API-ით (${r?.status()})`);
      }
    }
  }

  /**
   * 🔳 რამდენიმე POS-ის მონიშვნა → Download QR → ZIP
   *   ZIP-ში იმდენი QR, რამდენიც მოვნიშნეთ · თითო QR = მონიშნული POS-ის გადახდის ლინკი
   *   ბოლოს: ჩამოტვირთული ZIP იშლება · Clear → მონიშვნა მოიხსნა
   */
  async downloadSelectedQrs(count: number) {
    const { pos, page } = this;
    await this.page.goto('about:blank');
    const [res] = await Promise.all([page.waitForResponse(r => r.url().includes(LIST_API) && r.url().includes('pageSize=10')), pos.open()]);
    const selected = ((await res.json()).value.content as any[]).slice(0, count);

    // მონიშვნა
    for (const p of selected) await pos.selectRow(p.name).check();
    await expect(pos.selectedBar()).toHaveText(`${count} selected`);
    console.log(`☑️ მოვნიშნეთ ${count}: ${selected.map(p => `${p.name} (QR ${p.qrCode})`).join(', ')}`);
    await pause(page); // 👀

    // Download QR → ZIP
    const [download] = await Promise.all([page.waitForEvent('download'), pos.downloadQrBtn().click()]);
    await expect(pos.popup('QR codes downloaded')).toBeVisible();
    await pos.popupOk().click();
    await expect(pos.popup('QR codes downloaded')).toBeHidden();
    const zipPath = await download.path();
    const fs = require('fs');
    const zip: Buffer = fs.readFileSync(zipPath);
    expect(download.suggestedFilename(), 'ფაილის სახელი').toMatch(/-qr-codes-\d{4}-\d{2}-\d{2}\.zip$/);
    expect(zip.subarray(0, 4).toString('hex'), 'ფაილი ZIP-ია').toBe('504b0304');

    // ZIP → PNG-ები → QR → ლინკი
    const AdmZip = require('adm-zip');
    const { PNG } = require('pngjs');
    const jsQR = require('jsqr');
    const entries = new AdmZip(zip).getEntries().filter((e: any) => !e.isDirectory);
    expect(entries.length, 'ZIP-ში QR-ების რაოდენობა = მონიშნულების რაოდენობა').toBe(count);
    const urls: string[] = [];
    for (const e of entries) {
      expect(e.entryName, 'ფაილი PNG').toMatch(/\.png$/i);
      const img = PNG.sync.read(e.getData());
      const qr = jsQR(new Uint8ClampedArray(img.data), img.width, img.height);
      expect(qr, `${e.entryName}: QR უნდა იკითხებოდეს`).toBeTruthy();
      urls.push(qr.data);
      console.log(`   🔳 ${e.entryName} → ${qr.data}`);
    }
    // თითო QR — მონიშნული POS-ის ლინკი (receiverId = POS-ის id)
    const ids = urls.map(u => new URL(u).searchParams.get('receiverId')).sort();
    expect(ids, 'QR-ები = მონიშნული POS-ები').toEqual(selected.map(p => p.id).sort());
    console.log(`✅ ZIP: ${download.suggestedFilename()} (${Math.round(zip.length / 1024)} KB) · ${entries.length} QR, ყველა მონიშნული POS-ის`);
    await pause(page); // 👀

    // ჩამოტვირთული ZIP-ის წაშლა
    await download.delete();
    expect(fs.existsSync(zipPath), 'ჩამოტვირთული ZIP წაიშალა').toBe(false);
    console.log('🗑️ ჩამოტვირთული ZIP წაიშალა');

    // Clear → მონიშვნა მოიხსნა
    await pos.clearSelection().click();
    await expect(pos.selectedBar()).toBeHidden();
    for (const p of selected) await expect(pos.selectRow(p.name)).not.toBeChecked();
  }

  /** მარტივი POS (სახელი) → { name, id, cleanup } · cleanup შლის API-ით (ნეგატიური ტესტებისთვის) */
  async createSimple() {
    const { pos, page } = this;
    const name = `autotest pos ${Date.now()}`;
    await pos.open();
    await pos.newPosBtn().click();
    await pos.name().fill(name);
    const [res] = await Promise.all([
      page.waitForResponse(r => r.url().includes('/api/v1/branch/create') && r.request().method() === 'POST'),
      pos.createBtn().click(),
    ]);
    expect(res.status()).toBe(201);
    const id: string = (await res.json()).value[0].databaseId;
    const headers = Object.fromEntries(Object.entries(await res.request().allHeaders()).filter(([k]) => !k.startsWith(':') && k !== 'content-type' && k !== 'content-length'));
    await pos.popupOk().click();
    await this.searchFor(name);
    return {
      name, id,
      cleanup: async () => {
        const r = await page.request.delete(new URL(res.url()).origin + `/api/v1/branch/${id}`, { headers });
        console.log(`🧹 "${name}" წაიშალა (${r.status()})`);
      },
    };
  }
}
