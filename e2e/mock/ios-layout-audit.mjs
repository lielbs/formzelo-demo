// iPhone layout audit for the iOS app build (docs/ios/TESTFLIGHT_UX_REVIEW.md).
// WebKit at real iPhone screen sizes, light and dark. Playwright cannot report a notch, so the app's
// safe-area tokens (--fz-safe-*, src/index.css) are set to an iPhone's values and the status-bar /
// Dynamic Island / home-indicator zones are drawn on every screenshot. Per screen it checks:
//   - nothing you can tap sits under the status bar, the home indicator or the landscape sensor housing;
//   - no two pieces of text overlap (the Settings defect), within one layer of the page;
//   - scrolled to the end, nothing you can tap is left under the bottom bar (the dock);
//   - no horizontal overflow and no page errors;
//   - public pages: the page colour reaches both edges (the overscroll colour and the status-bar
//     colour match the page: no white strips).
// App screens open the forms list first, so the customer-form stylesheets are loaded, as they are
// on a real phone after a few minutes of use.
// Headless and local only; nothing is created anywhere.
//   App build (Tables mock): APP=http://localhost:5201 node e2e/mock/ios-layout-audit.mjs app
//   Customer forms (demo):   DEMO=http://localhost:5200 node e2e/mock/ios-layout-audit.mjs forms
//   Map, landscape:          APP=http://localhost:5201 node e2e/mock/ios-layout-audit.mjs landscape
// Options: TAG=before|after · ONLY=<screen prefix> · PHONES=se,15pro,15promax · SCHEMES=light,dark
//          SCALE=1.35 (larger iOS text) · WEBKIT_PATH=<Playwright WebKit> · STRICT=1 (exit 1 on findings)
import { devices, webkit } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { APP, DATE, LIVE, SLUG, VENUE_ID, wire } from './tables-mock.mjs';

const group = process.argv[2] ?? 'app';
const DEMO = process.env.DEMO ?? 'http://localhost:5200';
const TAG = process.env.TAG ?? 'after';
const ONLY = process.env.ONLY;
const SCALE = Number(process.env.SCALE ?? 1);
const OUT = `test-evidence/ios/layout-${TAG}/`;
mkdirSync(OUT, { recursive: true });
const WEBKIT = process.env.WEBKIT_PATH ? { executablePath: process.env.WEBKIT_PATH } : {};

// Inside the app the WebView owns the whole screen (no Safari bars): full screen sizes, and the
// status bar / home indicator heights iOS reports there.
const PHONES = {
  se: { device: { ...devices['iPhone SE'], viewport: { width: 375, height: 667 } }, top: 20, bottom: 0 },
  '15pro': { device: { ...devices['iPhone 15 Pro'], viewport: { width: 393, height: 852 } }, top: 59, bottom: 34 },
  '15promax': { device: { ...devices['iPhone 15 Pro Max'], viewport: { width: 430, height: 932 } }, top: 59, bottom: 34 },
  '15pro-land': { device: { ...devices['iPhone 15 Pro landscape'], viewport: { width: 852, height: 393 } }, top: 0, bottom: 21, side: 59 },
};

const APP_SCREENS = [
  ['home', '/app'], ['settings', '/app/settings'], ['brand', '/app/brand'], ['workflows', '/app/workflows'],
  ['requests', '/app/requests'], ['analytics', '/app/analytics'],
  ['tables', '/app/tables'], ['venue', `/app/tables/${VENUE_ID}`], ['setup', `/app/tables/${VENUE_ID}/setup`],
  ['menus', `/app/tables/${VENUE_ID}/menus`], ['design', `/app/tables/${VENUE_ID}/design`],
  ['reports', `/app/tables/${VENUE_ID}/reports`],
  ['shift-list', `${LIVE}?date=${DATE}`], ['shift-floor', `${LIVE}?date=${DATE}&view=floor`],
  ['shift-wait', `${LIVE}?date=${DATE}&view=waitlist`],
  ['guest-book', `/t/${SLUG}`, 'guest'], ['guest-menu', `/t/${SLUG}/menu`, 'guest'], ['guest-wait', `/t/${SLUG}/waitlist`, 'guest'],
];
const FORM_SCREENS = [
  ['form-flowers', '/f/bloom-flowers'], ['form-garage', '/f/autocare-repairs'], ['form-events', '/f/urban-table-events'],
  ['form-booking', '/f/urban-table-booking'], ['form-run', '/f/valley-run'], ['form-missing', '/f/no-such-form'],
];
const LANDSCAPE_SCREENS = [['map-full', `${LIVE}?date=${DATE}&view=floor`, 'map']];

const overlay = ({ top, bottom, side = 0 }) => {
  const zone = (css) => { const d = document.createElement('div'); d.setAttribute('data-audit-zone', ''); d.style.cssText = `position:fixed;z-index:2147483647;pointer-events:none;background:rgb(255 0 80 / 0.28);${css}`; document.body.appendChild(d); };
  if (top) zone(`top:0;left:0;right:0;height:${top}px;`);
  if (bottom) zone(`bottom:0;left:0;right:0;height:${bottom}px;`);
  if (side) { zone(`top:0;bottom:0;left:0;width:${side}px;`); zone(`top:0;bottom:0;right:0;width:${side}px;`); }
};

/** Runs in the page. */
const inspect = ({ top, bottom, side = 0, publicPage }) => {
  const H = innerHeight, W = innerWidth;
  // Inside a closed <details> nothing shows, though WebKit still reports sizes for it.
  const shut = (el) => { const d = el.closest('details:not([open])'); return !!d && !(el.closest('summary') && el.closest('summary').parentElement === d); };
  const visible = (el) => { const s = getComputedStyle(el); const r = el.getBoundingClientRect(); return s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05 && r.width > 1 && r.height > 1 && !el.closest('[data-audit-zone],[aria-hidden="true"],.sr-only') && !shut(el); };
  const name = (el) => (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 40);
  const pinned = (el) => { for (let p = el; p && p !== document.body; p = p.parentElement) { const pos = getComputedStyle(p).position; if (pos === 'fixed' || pos === 'sticky') return p; } return null; };
  const tappable = [...document.querySelectorAll('a[href],button,input:not([type="hidden"]),select,textarea,[role="button"],[role="tab"],[role="radio"],[role="switch"],summary')].filter(visible);
  const covered = [];
  for (const el of tappable) {
    const r = el.getBoundingClientRect();
    if (r.bottom <= 0 || r.top >= H) continue;
    // A control the page will scroll past is fine; one pinned (or at the top of the page) is not.
    const atRest = pinned(el) || window.scrollY === 0;
    if (atRest && r.top < top - 1) covered.push(`top: ${name(el)} (${Math.round(r.top)}–${Math.round(r.bottom)})`);
    if (bottom && pinned(el) && r.bottom > H - bottom + 1) covered.push(`bottom: ${name(el)} (${Math.round(r.top)}–${Math.round(r.bottom)})`);
    if (side && (r.left < side - 1 || r.right > W - side + 1)) covered.push(`side: ${name(el)} (${Math.round(r.left)}–${Math.round(r.right)})`);
  }
  const texts = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.textContent.trim() || !n.parentElement || !visible(n.parentElement)) continue;
    const range = document.createRange(); range.selectNodeContents(n);
    for (const r of range.getClientRects()) if (r.width > 2 && r.height > 4 && r.bottom > 0 && r.top < H) texts.push({ r, el: n.parentElement, t: n.textContent.trim().slice(0, 24) });
  }
  const overlaps = [];
  for (let i = 0; i < texts.length && overlaps.length < 8; i++) for (let j = i + 1; j < texts.length; j++) {
    const a = texts[i], b = texts[j];
    if (a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el)) continue;
    if (pinned(a.el) !== pinned(b.el)) continue;
    const x = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
    const y = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
    if (x > 4 && y > Math.min(a.r.height, b.r.height) * 0.35) overlaps.push(`"${a.t}" × "${b.t}"`);
  }
  const bg = (el) => el && getComputedStyle(el).backgroundColor;
  const pageEl = document.querySelector('.fz-page, .tb-page');
  return {
    covered: [...new Set(covered)].slice(0, 12),
    overlaps: [...new Set(overlaps)].slice(0, 8),
    overflow: document.documentElement.scrollWidth - W,
    htmlBg: bg(document.documentElement), bodyBg: bg(document.body), pageBg: bg(pageEl),
    themeColor: [...document.querySelectorAll('meta[name="theme-color"]')].filter((m) => !m.media || matchMedia(m.media).matches).map((m) => m.content)[0] ?? '',
    publicPage,
  };
};

/** Scrolled to the end: is anything you can tap left under a bar pinned to the bottom? */
const underDock = async () => {
  window.scrollTo(0, document.documentElement.scrollHeight);
  await new Promise((r) => setTimeout(r, 400));
  const H = innerHeight;
  const pinnedBottom = [...document.querySelectorAll('body *')].filter((el) => { const s = getComputedStyle(el); if (s.position !== 'fixed' && s.position !== 'sticky') return false; const r = el.getBoundingClientRect(); return r.height > 30 && r.height < H / 2 && r.bottom >= H - 40 && r.top > H / 2 && s.visibility !== 'hidden' && s.display !== 'none'; });
  const barTop = Math.min(...pinnedBottom.map((el) => el.getBoundingClientRect().top), H);
  const inBar = (el) => pinnedBottom.some((b) => b.contains(el));
  const hidden = [...document.querySelectorAll('a[href],button,input:not([type="hidden"]),select,textarea,summary')].filter((el) => {
    if (inBar(el)) return false;
    for (let p = el; p && p !== document.body; p = p.parentElement) { const pos = getComputedStyle(p).position; if (pos === 'fixed' || pos === 'sticky') return false; }
    const d = el.closest('details:not([open])'); if (d && !(el.closest('summary')?.parentElement === d)) return false;
    const r = el.getBoundingClientRect(); const s = getComputedStyle(el);
    return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none' && !el.closest('.sr-only,[aria-hidden="true"]') && r.bottom > barTop + 4 && r.top < H;
  }).map((el) => (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().slice(0, 30));
  window.scrollTo(0, 0);
  await new Promise((r) => setTimeout(r, 300));
  return hidden;
};

/** Larger iOS text, emulated: what -webkit-text-size-adjust does on an iPhone (text grows, boxes do not).
 *  Desktop WebKit ignores that property, so every element's text is grown here instead. */
const scaleText = (scale) => {
  const all = [...document.querySelectorAll('body *')].filter((el) => (!el.closest('svg') || el.tagName === 'svg') && !el.closest('.fz-dock'));
  const sizes = all.map((el) => parseFloat(getComputedStyle(el).fontSize));
  all.forEach((el, i) => { if (sizes[i]) el.style.setProperty('font-size', `${(sizes[i] * scale).toFixed(2)}px`, 'important'); });
};

const same = (a, b) => (a ?? '').replace(/\s/g, '') === (b ?? '').replace(/\s/g, '');
const hexToRgb = (hex) => { const m = /^#?([0-9a-f]{6})$/i.exec(hex ?? ''); if (!m) return hex; const n = parseInt(m[1], 16); return `rgb(${n >> 16},${(n >> 8) & 255},${n & 255})`; };

const browser = await webkit.launch(WEBKIT);
const report = [];
const screens = group === 'forms' ? FORM_SCREENS.map(([n, p]) => [n, p, 'form']) : group === 'landscape' ? LANDSCAPE_SCREENS : APP_SCREENS;
const phones = group === 'landscape' ? ['15pro-land'] : process.env.PHONES ? process.env.PHONES.split(',') : ['15pro', 'se'];
const schemes = process.env.SCHEMES ? process.env.SCHEMES.split(',') : ['light', 'dark'];
for (const phone of phones) for (const scheme of schemes) for (const [name, path, kind] of screens) {
  if (ONLY && !name.startsWith(ONLY)) continue;
  const p = PHONES[phone];
  const insets = { top: p.top, bottom: p.bottom, side: p.side ?? 0 };
  const context = await browser.newContext({ ...p.device, colorScheme: scheme, locale: 'he-IL', timezoneId: 'Asia/Jerusalem' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  await page.addInitScript(({ top, bottom, side, scale }) => {
    const apply = () => {
      const s = document.documentElement.style;
      s.setProperty('--fz-safe-top', `${top}px`); s.setProperty('--fz-safe-bottom', `${bottom}px`);
      s.setProperty('--fz-safe-left', `${side}px`); s.setProperty('--fz-safe-right', `${side}px`);
      if (scale !== 1) s.setProperty('--fz-text-scale', String(scale));
    };
    if (document.documentElement) apply(); document.addEventListener('DOMContentLoaded', apply);
  }, { ...insets, scale: SCALE });
  const tag = `${phone}${SCALE !== 1 ? `-x${SCALE}` : ''}-${scheme}-${name}`;
  try {
    if (group === 'forms') {
      await page.goto(DEMO + path, { timeout: 120_000 });
    } else {
      await wire(page, { signedIn: kind !== 'guest' });
      if (kind === 'guest') await page.goto(APP + path, { timeout: 120_000 });
      else {
        // Through the forms list first: its previews load the customer-form stylesheets.
        await page.goto(APP + '/app/workflows', { timeout: 120_000 });
        await page.waitForTimeout(1500);
        await page.evaluate((to) => { history.pushState({}, '', to); dispatchEvent(new PopStateEvent('popstate')); }, path);
      }
    }
    await page.waitForLoadState('networkidle', { timeout: 30_000 }).catch(() => {});
    await page.waitForTimeout(1600);
    if (SCALE !== 1) { await page.evaluate(scaleText, SCALE); await page.waitForTimeout(300); }
    if (kind === 'map') {
      await page.getByRole('button', { name: 'מפה במסך מלא' }).click();
      await page.waitForTimeout(900);
    }
    const r = await page.evaluate(inspect, { ...insets, publicPage: kind === 'form' || kind === 'guest' });
    const docked = kind === 'map' ? [] : await page.evaluate(underDock);
    const edges = [];
    if (r.publicPage && r.pageBg) {
      if (!same(r.htmlBg, r.pageBg)) edges.push(`overscroll ${r.htmlBg} ≠ page ${r.pageBg}`);
    }
    if (group === 'forms' && r.themeColor && r.pageBg) {
      // The status bar takes the colour of the page's top edge.
      const topPixel = await page.evaluate(() => { const el = document.elementFromPoint(innerWidth / 2, 1); let e = el; while (e && getComputedStyle(e).backgroundColor.replace(/\s/g, '') === 'rgba(0,0,0,0)') e = e.parentElement; return e ? getComputedStyle(e).backgroundColor : ''; });
      if (topPixel && !same(hexToRgb(r.themeColor), topPixel)) edges.push(`status bar ${r.themeColor} ≠ top edge ${topPixel}`);
    }
    await page.evaluate(overlay, insets);
    await page.screenshot({ path: `${OUT}${tag}.png` });
    const findings = r.covered.length + r.overlaps.length + docked.length + edges.length + (r.overflow > 1 ? 1 : 0) + errors.length;
    report.push({ phone, scheme, scale: SCALE, name, ...r, docked, edges, errors });
    console.log(`${tag.padEnd(34)} ${findings ? `✗ covered ${r.covered.length} · overlaps ${r.overlaps.length} · under dock ${docked.length} · edges ${edges.length} · overflow ${r.overflow} · errors ${errors.length}` : 'ok'}`);
    for (const c of r.covered) console.log(`      ${c}`);
    for (const o of r.overlaps) console.log(`      overlap ${o}`);
    for (const d of docked) console.log(`      under the dock: ${d}`);
    for (const e of edges) console.log(`      edge: ${e}`);
    for (const e of errors) console.log(`      error: ${e}`);
  } catch (e) {
    report.push({ phone, scheme, name, error: String(e).slice(0, 300) });
    console.log(`${tag} ERROR ${String(e).split('\n')[0]}`);
  }
  await context.close();
}
await browser.close();
writeFileSync(`${OUT}report-${group}${SCALE !== 1 ? `-x${SCALE}` : ''}.json`, JSON.stringify(report, null, 2));
const failing = report.filter((r) => r.error || r.covered?.length || r.overlaps?.length || r.docked?.length || r.edges?.length || r.overflow > 1 || r.errors?.length);
console.log(`\n${failing.length} of ${report.length} screens with findings → ${OUT}`);
if (process.env.STRICT === '1' && failing.length) process.exit(1);
