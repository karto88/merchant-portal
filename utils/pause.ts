import { Page } from '@playwright/test';

/**
 * 👀 პაუზა მნიშვნელოვან ეკრანებზე (ფორმა შევსებულია, დადასტურება, შედეგი, ბალანსი), რომ თვალით ნახო
 *   default 2 წმ · PAUSE=4000 npx playwright test … → 4 წმ · PAUSE=0 → პაუზის გარეშე (სწრაფად)
 */
export const PAUSE = Number(process.env.PAUSE ?? 2_000);
export const pause = (page: Page) => page.waitForTimeout(PAUSE);
