// The iOS app build in a browser (docs/IOS_APP_STORE_PLAN_2026-12.he.md, stage 2), on the fictional
// Tables venue. Checks what App Review and guests would see, in light and in dark:
//   - every shared link is the public https address, never capacitor://localhost or the page's own;
//   - marketing, pricing, demo and operator addresses land on the app's home;
//   - the privacy notice is reachable before and after sign-in;
//   - no page of the app mentions pricing.
//   - a notification's link opens the booking or the waitlist, and settings carry the notifications card.
// Headless and local only; nothing is created anywhere.
//   1. Start the app build against the mock (Claude preview "ios-native-mock", or):
//        VITE_NATIVE=1 VITE_PUBLIC_APP_URL=https://formangle.rockstackds.com/live npm run dev:mock 5201
//   2. APP=http://localhost:5201 node e2e/mock/native-app.mjs   → test-evidence/ios/<date>/*.png
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { APP, DATE, LIVE, SLUG, VENUE_ID, uid, wire } from './tables-mock.mjs';

const PUBLIC = 'https://formangle.rockstackds.com/live';
const OUT = `test-evidence/ios/${new Date().toISOString().slice(0, 10)}/`;
mkdirSync(OUT, { recursive: true });
const failures = [];
const check = (ok, message) => { if (!ok) failures.push(message); console.log(`${ok ? '  ok  ' : '  FAIL'} ${message}`); };

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
for (const scheme of ['light', 'dark']) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, colorScheme: scheme, locale: 'he-IL', timezoneId: 'Asia/Jerusalem' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await wire(page);
  const open = async (path) => {
    await page.goto(APP + path, { timeout: 120_000 });
    await page.waitForLoadState('networkidle', { timeout: 30_000 }).catch(() => {});
    await page.waitForTimeout(1200);
  };

  console.log(`\n${scheme}`);
  await open('/app');
  const app = await page.content();
  check(!/מחירים|\/pricing/.test(await page.locator('body').innerText()), 'the app home does not mention pricing');
  check(!app.includes('capacitor://'), 'no capacitor:// address on the app home');

  for (const path of ['/pricing', '/tour', '/demo', '/themes', '/operator']) {
    await open(path);
    check(new URL(page.url()).pathname === '/app', `${path} lands on the app home`);
  }

  await open(`/app/tables/${VENUE_ID}`);
  const link = await page.getByLabel('קישור ההזמנות').inputValue().catch(() => '');
  check(link === `${PUBLIC}/t/${SLUG}`, `the booking link is the public address (${link})`);
  const hrefs = await page.locator('a[target="_blank"]').evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''));
  check(hrefs.every((h) => /^(https:|mailto:|tel:)/.test(h)), `every "new tab" link on the venue page is absolute (${hrefs.length})`);
  check(await page.getByRole('button', { name: 'הורדת הקוד כקובץ' }).isVisible(), 'the QR file is a button (works in the app), not a download link');
  await page.screenshot({ path: `${OUT}venue-${scheme}.png`, fullPage: true });

  // A tapped notification lands on the booking, or on the waitlist (src/lib/push.ts → HostShift).
  await open(`${LIVE}?date=${DATE}&r=${uid(500)}`);
  check(await page.getByRole('complementary', { name: 'פרטים' }).getByText('אלון ברק').first().isVisible(), 'a booking notification opens that booking');
  check(!new URL(page.url()).searchParams.has('r'), 'and is used once');
  await open(`${LIVE}?date=${DATE}&view=waitlist`);
  // (on a phone the view switcher sits in the dock; the waitlist's own guests show only in its view)
  check(await page.getByText('ענבל ורון').first().isVisible(), 'a waitlist notification opens the waitlist');

  await open('/app/settings');
  check(await page.getByRole('link', { name: 'פרטיות ותנאי שימוש' }).isVisible(), 'the privacy notice is linked from the account card');
  check(await page.getByRole('button', { name: 'מחיקת החשבון' }).isVisible(), 'account deletion is in the app (5.1.1(v))');
  check(await page.getByRole('heading', { name: 'התראות' }).isVisible(), 'the notifications card is in settings');
  check((await page.getByRole('list', { name: 'סוגי התראות' }).getByRole('switch').count()) === 4, 'one switch per kind the owner receives');
  await page.screenshot({ path: `${OUT}settings-${scheme}.png`, fullPage: true });

  await open('/privacy');
  check(!/מחירים|סביבות דמו|צפו בהדגמה/.test(await page.locator('body').innerText()), 'the privacy page carries no marketing navigation');
  check(await page.getByRole('link', { name: 'חזרה לאפליקציה' }).isVisible(), 'the privacy page leads back to the app');
  await page.screenshot({ path: `${OUT}privacy-${scheme}.png` });

  check(errors.length === 0, `no page errors (${errors.slice(0, 3).join(' | ')})`);
  await context.close();
}

const signedOut = await browser.newPage({ viewport: { width: 390, height: 844 } });
await wire(signedOut, { signedIn: false });
await signedOut.goto(`${APP}/app`, { timeout: 120_000 });
await signedOut.waitForTimeout(1500);
check(await signedOut.getByRole('link', { name: 'פרטיות ותנאי שימוש' }).isVisible(), 'the privacy notice is linked from the sign-in screen');
await signedOut.screenshot({ path: `${OUT}sign-in-light.png` });
await browser.close();

console.log(failures.length ? `\n${failures.length} check(s) failed` : '\nAll app-build checks passed.');
process.exit(failures.length ? 1 : 0);
