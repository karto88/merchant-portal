import { test as setup } from '@playwright/test';
import fs from 'fs';
import { PortalAuthPage } from '../pages/PortalAuthPage';

const AUTH_FILE = 'playwright/.auth/merchant.json';

/** შენახული სესია ჯერ ვალიდურია? — accessToken (JWT) ვადას ვამოწმებთ ფაილიდან, ბრაუზერის გახსნის გარეშე */
function savedSessionValid(): boolean {
  if (!fs.existsSync(AUTH_FILE)) return false;
  try {
    const { cookies } = JSON.parse(fs.readFileSync(AUTH_FILE, 'utf8'));
    const token = cookies.find((c: any) => c.name === 'accessToken')?.value;
    const { exp } = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
    const minutesLeft = (exp * 1000 - Date.now()) / 60_000;
    console.log(`🔑 ტოკენს დარჩა ${Math.floor(minutesLeft / 60)}სთ ${Math.floor(minutesLeft % 60)}წთ`);
    return minutesLeft > 15; // 15 წთ-ზე ნაკლები → ახლიდან შესვლა (ტესტის შუაში რომ არ ამოიწუროს)
  } catch {
    return false;
  }
}

// 🔐 ერთხელ შესვლა ვებიდან → სესია ფაილში → ყველა ტესტი უკვე დალოგინებული იწყება
//   💡 სესია ვალიდურია → ბრაუზერი საერთოდ არ იხსნება (აღარ ირთვება/ითიშება ზედმეტად)
//   🔓 ვადაგასულია → იხსნება ბრაუზერი, reCAPTCHA-ს ხელით მონიშნავ, დანარჩენს ტესტი აკეთებს
setup('Merchant portal — შესვლა', async ({ playwright, request }) => {
  setup.setTimeout(8 * 60_000); // reCAPTCHA-ს ხელით მოსანიშნად დრო

  if (savedSessionValid()) {
    console.log('♻️ შენახული სესია ვალიდურია — login გამოტოვებულია');
    return;
  }

  const browser = await playwright.chromium.launch({ headless: false, args: ['--start-maximized'] });
  const context = await browser.newContext({ viewport: null });
  const page = await context.newPage();
  try {
    await new PortalAuthPage(page, request).loginViaUI();
    await context.storageState({ path: AUTH_FILE });
    console.log(`✅ Logged in (UI): ${process.env.MERCHANT_PHONE} (${process.env.MERCHANT_USER_TYPE || 'BUSINESS'})`);
  } finally {
    await browser.close();
  }
});
