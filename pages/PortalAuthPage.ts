import { APIRequestContext, Page } from '@playwright/test';
import { assertCondition, assertField } from '../utils/assertions';

export const PORTAL = 'https://dev.portal.keepz.me';
const PORTAL_AUTH = 'https://walletportal.dev.keepz.me/api/v1/auth';
const PORTAL_OTP = '111111';
const OP = 'Merchant portal login';

/**
 * Merchant portal-ში შესვლა (admins/DEV LoginRolesHelper.portalLogin-ის კოპია)
 *   📋 API-ით: pre-login → validate-and-send-otp → web-login (დევზე OTP 111111)
 *      → accessToken / refreshToken cookie-ში → /dashboard
 *   💡 UI-ით შესვლას reCAPTCHA აჩერებს — ის მხოლოდ /auth/exists-ზეა, შესვლის API-ზე არა
 *   ექაუნტი .env-შია: MERCHANT_PHONE / MERCHANT_PASSWORD / MERCHANT_USER_TYPE
 */
export class PortalAuthPage {
  constructor(private page: Page, private request: APIRequestContext) {}

  /** reCAPTCHA v2 checkbox მონიშნულია? (anchor iframe-ში #recaptcha-anchor aria-checked=true) */
  private async captchaTicked(): Promise<boolean> {
    for (const f of this.page.frames()) {
      if (!f.url().includes('api2/anchor') || f.url().includes('size=invisible')) continue;
      const v = await f.evaluate(() => (globalThis as any).document.querySelector('#recaptcha-anchor')?.getAttribute('aria-checked')).catch(() => null);
      if (v === 'true') return true;
    }
    return false;
  }

  /**
   * 🖥️ ვებიდან შესვლა: ნომერი → [reCAPTCHA] → პაროლი → ანგარიშის ტიპი → OTP → /dashboard
   *   ⚠️ სანამ დევზე reCAPTCHA არ გაითიშება: თუ "I'm not a robot" გამოჩნდა,
   *      ტესტი ელოდება (captchaWaitMs), რომ ხელით მონიშნო — მერე თვითონ აგრძელებს
   */
  async loginViaUI(phone = process.env.MERCHANT_PHONE!, password = process.env.MERCHANT_PASSWORD!,
    userType = process.env.MERCHANT_USER_TYPE || 'BUSINESS', captchaWaitMs = 300_000) {
    const p = this.page;
    const continueBtn = p.getByRole('button', { name: 'Continue' });

    // 1️⃣ ნომერი
    await p.goto(`${PORTAL}/login`, { waitUntil: 'networkidle' });
    await p.locator('input[name=phone]').fill(phone);
    await continueBtn.click();

    // 2️⃣ reCAPTCHA (v3 ქულა დაბალია → v2 checkbox) — ან პირდაპირ /password
    const captchaFrame = p.locator('iframe[src*="api2/anchor"]:not([src*="size=invisible"])');
    await Promise.race([
      p.waitForURL(/\/password/, { timeout: 15_000 }),
      captchaFrame.waitFor({ state: 'visible', timeout: 15_000 }),
    ]).catch(() => {});
    if (!/\/password/.test(p.url())) {
      console.log('🤖 reCAPTCHA — მონიშნე "I\'m not a robot" ბრაუზერში (Continue-ს ნუ დააჭერ)...');
      const t0 = Date.now();
      while (!(await this.captchaTicked())) {
        assertCondition(OP, Date.now() - t0 < captchaWaitMs, 'reCAPTCHA არ მოინიშნა დროულად',
          'მონიშნული checkbox', `${captchaWaitMs / 1000}s გავიდა`);
        await p.waitForTimeout(1000);
      }
      await continueBtn.click();
    }

    // 3️⃣ პაროლი
    await p.waitForURL(/\/password/);
    await p.locator('input[name=password]').fill(password);
    await continueBtn.click();

    // 4️⃣ ანგარიშის ტიპი (Individual account / Business account)
    await p.waitForURL(/\/account-selection/);
    const typeLabel = userType === 'BUSINESS' ? 'Business account' : 'Individual account';
    await p.getByRole('button', { name: typeLabel }).click();

    // 5️⃣ OTP (დევზე 111111)
    await p.waitForURL(/\/otp/);
    await p.getByLabel('Enter the code').fill(PORTAL_OTP);
    const verify = p.getByRole('button', { name: 'Verify and sign in' });
    if (await verify.isEnabled().catch(() => false) && /\/otp/.test(p.url())) await verify.click().catch(() => {});

    // 6️⃣ dashboard
    await p.waitForURL(/\/dashboard/, { timeout: 30_000 });
  }

  /** 🔌 API-ით შესვლა (reCAPTCHA-ს გარეშე) — სათადარიგო გზა */
  async loginViaApi(phone = process.env.MERCHANT_PHONE!, password = process.env.MERCHANT_PASSWORD!,
    userType = process.env.MERCHANT_USER_TYPE || 'BUSINESS') {
    const preRes = await this.request.post(`${PORTAL_AUTH}/pre-login`, {
      data: { countryCode: '995', mobileNumber: phone, password },
    });
    const pre = await preRes.json().catch(() => ({}));
    assertCondition(OP, preRes.ok() && !!pre.value?.sessionToken, 'pre-login ვერ შესრულდა', 'HTTP 200 + sessionToken',
      { status: preRes.status(), body: pre });
    const types = (pre.value.userTypes ?? []).map((t: any) => t.type);
    assertCondition(OP, types.includes(userType), `ექაუნტს არ აქვს ტიპი ${userType}`, userType, pre.value.userTypes);

    const sessionToken = pre.value.sessionToken;
    const otpRes = await this.request.post(`${PORTAL_AUTH}/validate-and-send-otp`, { data: { sessionToken, userType } });
    assertCondition(OP, otpRes.ok(), 'validate-and-send-otp ვერ შესრულდა', 'HTTP 200',
      { status: otpRes.status(), body: await otpRes.text().catch(() => '') });

    const loginRes = await this.request.post(`${PORTAL_AUTH}/web-login`, {
      data: { countryCode: '995', mobileNumber: phone, otp: PORTAL_OTP, sessionToken, userType, deviceToken: null },
    });
    const login = await loginRes.json().catch(() => ({}));
    assertCondition(OP, loginRes.ok() && !!login.value?.accessToken, 'web-login ვერ შესრულდა', 'HTTP 200 + accessToken',
      { status: loginRes.status(), message: login.message });
    assertField(OP, login.value, 'needsPasswordUpdate', false);

    const domain = new URL(PORTAL).hostname;
    await this.page.context().addCookies([
      { name: 'accessToken', value: login.value.accessToken, domain, path: '/' },
      { name: 'refreshToken', value: login.value.refreshToken, domain, path: '/' },
    ]);
    await this.page.goto(`${PORTAL}/dashboard`);
    await this.page.waitForURL(/\/dashboard/, { timeout: 30_000 });
  }
}
