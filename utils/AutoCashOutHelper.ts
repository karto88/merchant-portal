import { expect, Page } from '@playwright/test';
import { DashboardPage, Schedule, SCHEDULE } from '../pages/DashboardPage';
import { pause } from './pause';

/**
 * 🔄 Auto cash out — განრიგის შეცვლა (Dashboard → Auto cash out მოდალი)
 *   ტესტები: tests/dashboard.spec.ts · selector-ები: pages/DashboardPage.ts
 *
 *   ერთ სესიაში, თითო განრიგზე (Daily → Weekly → Monthly → ბოლოს ისევ Instant).
 *   განრიგი მხოლოდ ჩართულზე იცვლება → გამორთული თუ დაგვხვდა, ჯერ ვრთავთ. ბოლოს სვიჩს ყოველთვის ვთიშავთ:
 *   1. Auto cash out → განრიგი → აღწერის ტექსტი შეიცვალა → Save → PUT /wallet/config (mode)
 *   2. refresh → GET /wallet/config ინახავს ახალ mode-ს → მოდალი ხელახლა → არჩეულია ეს განრიგი
 */
export class AutoCashOutHelper {
  private d: DashboardPage;

  constructor(private page: Page) {
    this.d = new DashboardPage(page);
  }

  /** ერთი განრიგის არჩევა → Save → refresh → დაიმახსოვრა? */
  private async setSchedule(name: Schedule) {
    const { d, page } = this;
    const { mode, text } = SCHEDULE[name];

    await d.autoCashOutBtn().click();
    await expect(d.autoCashOutModal()).toBeVisible();
    await expect(d.autoCashOutSwitch(), 'მოდალში სვიჩი სერვერის მსგავსად ჩართული უნდა იყოს').toBeChecked();
    await d.scheduleBtn(name).click();
    await expect(d.scheduleText()).toHaveText(text);
    await pause(this.page); // 👀
    const [res] = await Promise.all([d.waitApi('/api/v1/wallet/config', 'PUT'), d.autoCashOutSave().click()]);
    expect(res.request().postDataJSON(), 'Save-ის request').toEqual({ enabled: true, cashOutMode: mode });
    expect(res.status()).toBe(200);
    expect((await res.json()).value.cashOutMode).toBe(mode);
    await expect(d.autoCashOutModal()).toBeHidden();

    // refresh → დაიმახსოვრა?
    const { config } = await d.open();
    expect(config, `${name}: refresh-ის შემდეგ config`).toEqual({ enabled: true, cashOutMode: mode });
    await d.autoCashOutBtn().click();
    await expect(d.scheduleText(), `${name}: მოდალში ისევ ${name} უნდა იყოს არჩეული`).toHaveText(text);
    await pause(this.page); // 👀
    await page.keyboard.press('Escape');
    await expect(d.autoCashOutModal()).toBeHidden();
    await page.waitForTimeout(1_000); // ⚠️ ფრონტის ბაგი: დახურვისთანავე ხელახლა გახსნისას სვიჩი გამორთულად ჩანს
    console.log(`✅ Auto cash out → ${name} (${mode}) შეინახა და refresh-ის შემდეგაც დარჩა`);
  }

  async changeScheduleAndRestore() {
    const { config } = await this.d.open();
    console.log(`🔄 Auto cash out თავიდან: ${JSON.stringify(config)}`);
    if (!config.enabled) await this.setEnabled(true); // განრიგი მხოლოდ ჩართულზე იცვლება

    for (const s of ['Daily', 'Weekly', 'Monthly'] as Schedule[]) await this.setSchedule(s);
    await this.setSchedule('Instant'); // ↩️ ბოლოს ისევ Instant
    await this.setEnabled(false);      // ↩️ და სვიჩს ვთიშავთ (ბალანსის ფლოუ)
  }

  /** სვიჩის ჩართვა/გამორთვა → Save → refresh → დაიმახსოვრა? */
  private async setEnabled(on: boolean) {
    const { d, page } = this;
    const flow = on ? 'სტანდარტული ფლოუ (ჩართული)' : 'ბალანსის ფლოუ (გამორთული)';

    await d.autoCashOutBtn().click();
    await expect(d.autoCashOutModal()).toBeVisible();
    await d.autoCashOutSwitch().setChecked(on);
    await expect(d.autoCashOutSwitch()).toBeChecked({ checked: on });
    await pause(this.page); // 👀
    const [res] = await Promise.all([d.waitApi('/api/v1/wallet/config', 'PUT'), d.autoCashOutSave().click()]);
    console.log(`   PUT /wallet/config ${JSON.stringify(res.request().postDataJSON())} → ${res.status()}`);
    expect(res.request().postDataJSON().enabled, 'Save-ის request: enabled').toBe(on);
    expect(res.status()).toBe(200);
    expect((await res.json()).value.enabled).toBe(on);
    await expect(d.autoCashOutModal()).toBeHidden();

    // refresh → დაიმახსოვრა?
    const { config } = await d.open();
    expect(config.enabled, `${flow}: refresh-ის შემდეგ config.enabled`).toBe(on);
    await d.autoCashOutBtn().click();
    await expect(d.autoCashOutSwitch(), `${flow}: მოდალში სვიჩი`).toBeChecked({ checked: on });
    await pause(this.page); // 👀
    await page.keyboard.press('Escape');
    await expect(d.autoCashOutModal()).toBeHidden();
    await page.waitForTimeout(1_000); // ⚠️ ფრონტის ბაგი: დახურვისთანავე ხელახლა გახსნისას სვიჩი გამორთულად ჩანს
    console.log(`✅ Auto cash out → ${flow} შეინახა და refresh-ის შემდეგაც დარჩა (${JSON.stringify(config)})`);
  }

  /** სვიჩი: ჩართვა (სტანდარტული ფლოუ) → გამორთვა (ბალანსის ფლოუ). ბოლოს გამორთული რჩება */
  async toggleFlowAndRestore() {
    const { config } = await this.d.open();
    console.log(`🔄 Auto cash out თავიდან: ${JSON.stringify(config)}`);

    if (!config.enabled) await this.setEnabled(true); // სტანდარტული ფლოუ
    await this.setEnabled(false);                     // ↩️ ბოლოს გამორთული — ბალანსის ფლოუ
  }
}
