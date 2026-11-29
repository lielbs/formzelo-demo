// Dark-mode readability sweep: every staff screen on a phone in dark mode, and every state behind it
// (each tab, each disclosure, a generated "new form" result, open menus), checked with axe's
// colour-contrast rule. Catches text that disappears on a pale box, which a first-paint check misses.
// Headless and local only; nothing is created anywhere.
//   Formangle demo:  DEMO=http://localhost:5200 node e2e/mock/dark-contrast.mjs demo
//   Tables mock:     APP=http://localhost:5199  node e2e/mock/dark-contrast.mjs tables
import AxeBuilder from '@axe-core/playwright';
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { APP, LIVE, SLUG, VENUE_ID, wire } from './tables-mock.mjs';

const group = process.argv[2] ?? 'demo';
const only = process.argv[3];
const DEMO = process.env.DEMO ?? 'http://localhost:5200';
const SIZE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, colorScheme: process.env.SCHEME ?? 'dark' };

const newFormResult = async (page) => {
  // "Describe" is the first way in; open it if another one is selected.
  if (!(await page.locator('#prompt').isVisible().catch(() => false))) await page.locator('[role="radio"]').first().click();
  await page.locator('#prompt').fill('אישור תיקונים במוסך: פרטי רכב, תיאור התקלה, הצעת מחיר ואישור הלקוח, עם תשלום מקדמה ושליחת חשבונית.');
  await page.locator('form button[type="submit"]').first().click();
  await page.waitForTimeout(2500);
};
const openMenus = async (page) => {
  for (const b of await page.locator('button[aria-haspopup], button[aria-expanded="false"]').all()) {
    if (await b.isVisible().catch(() => false)) { await b.click().catch(() => {}); await page.waitForTimeout(300); return; }
  }
};

// Reports: every folded section open (on a phone only the first one starts open), and the export menu.
const openSections = async (page) => {
  const closed = page.locator('.rp-section h2 button[aria-expanded="false"]');
  while (await closed.count()) { await closed.first().click(); await page.waitForTimeout(150); }
  await page.getByRole('button', { name: 'ייצוא' }).click().catch(() => {});
  await page.waitForTimeout(400);
};
const DEMO_SCREENS = [
  ['dashboard', '/app'], ['workflows', '/app/workflows'], ['new', '/app/workflows/new', newFormResult], ['studio', 'first:/app/workflows'],
  ['requests', '/app/requests'], ['request', 'first:/app/requests', openMenus], ['brand', '/app/brand'], ['analytics', '/app/analytics'], ['settings', '/app/settings'],
];
const TABLES = [
  ['tables-home', '/app/tables', true], ['venue', `/app/tables/${VENUE_ID}`, true], ['setup', `/app/tables/${VENUE_ID}/setup`, true],
  ['menus', `/app/tables/${VENUE_ID}/menus`, true], ['design', `/app/tables/${VENUE_ID}/design`, true], ['reports', `/app/tables/${VENUE_ID}/reports`, true, openSections], ['reports-day', `/app/tables/${VENUE_ID}/reports?kind=day`, true, openSections],
  ['live', LIVE, true], ['live-add', `${LIVE}?add=1`, true], ['guest-book', `/t/${SLUG}`, false], ['guest-menu', `/t/${SLUG}/menu`, false],
];

const browser = await chromium.launch({ channel: process.env.E2E_BROWSER_CHANNEL === 'chromium' ? undefined : (process.env.E2E_BROWSER_CHANNEL ?? 'msedge') });
const report = [];
const seen = new Set();
const check = async (page, screen, state) => {
  const result = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
  const nodes = result.violations.flatMap((v) => v.nodes);
  const fresh = nodes.filter((n) => { const k = `${screen}|${n.target.join(' ')}`; if (seen.has(k)) return false; seen.add(k); return true; });
  for (const n of fresh) report.push({ screen, state, target: n.target.join(' '), html: n.html.slice(0, 160), why: (n.any[0]?.message ?? '').slice(0, 200) });
  console.log(`${screen.padEnd(12)} ${state.padEnd(28)} ${fresh.length ? `✗ ${fresh.length}` : 'ok'}`);
};

const screens = group === 'demo' ? DEMO_SCREENS.map(([n, p, act]) => [n, p, false, act]) : TABLES;
for (const [name, path, signedIn, act] of screens) {
  if (only && !name.startsWith(only)) continue;
  const context = await browser.newContext({ ...SIZE, locale: 'he-IL', timezoneId: 'Asia/Jerusalem' });
  const page = await context.newPage();
  try {
    let url;
    if (group === 'demo') {
      let target = path;
      if (path.startsWith('first:')) {
        const list = path.slice(6);
        await page.goto(DEMO + list, { timeout: 120_000 });
        target = await page.locator(`a[href^="${list}/"]:not([href$="/new"])`).first().getAttribute('href', { timeout: 30_000 });
      }
      url = DEMO + target;
    } else {
      await wire(page, { signedIn });
      url = APP + path;
    }
    await page.goto(url, { timeout: 120_000 });
    await page.waitForLoadState('networkidle', { timeout: 30_000 }).catch(() => {});
    await page.waitForTimeout(1500);
    await check(page, name, 'first paint');
    // Every tab and segmented choice in turn.
    const tabs = page.locator('[role="tab"]:visible, [role="radio"]:visible');
    const n = Math.min(await tabs.count(), 12);
    for (let i = 0; i < n; i++) {
      const t = tabs.nth(i);
      const label = ((await t.textContent().catch(() => '')) ?? '').trim().slice(0, 20);
      const selected = await t.getAttribute('aria-selected', { timeout: 2000 }).catch(() => null);
      const checked = await t.getAttribute('aria-checked', { timeout: 2000 }).catch(() => null);
      if (selected === 'true' || checked === 'true') continue;
      await t.click({ timeout: 3000 }).catch(() => {});
      // Let entry animations finish: text mid-fade is not what the reader sees.
      await page.waitForTimeout(1300);
      await check(page, name, `tab: ${label}`);
    }
    // Every closed disclosure.
    for (const s of (await page.locator('details:not([open]) > summary:visible').all()).slice(0, 6)) {
      await s.click({ timeout: 3000 }).catch(() => {});
    }
    await page.waitForTimeout(300);
    await check(page, name, 'disclosures open');
    // The action starts from a fresh load (the tab walk may have left another tab open).
    if (act) {
      await page.goto(url, { timeout: 120_000 });
      await page.waitForLoadState('networkidle', { timeout: 30_000 }).catch(() => {});
      await page.waitForTimeout(1000);
      await act(page);
      await check(page, name, 'action');
    }
  } catch (e) {
    report.push({ screen: name, error: String(e).slice(0, 300) });
    console.log(`${name.padEnd(12)} ERROR ${String(e).split(String.fromCharCode(10))[0]}`);
  }
  await context.close();
}
await browser.close();
mkdirSync('test-evidence/ux', { recursive: true });
writeFileSync(`test-evidence/ux/dark-contrast-${group}.json`, JSON.stringify(report, null, 2));
console.log(`\n${report.filter((r) => r.target).length} unreadable spots`);
