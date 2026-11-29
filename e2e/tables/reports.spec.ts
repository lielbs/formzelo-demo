/**
 * Owner reports on the local stack (docs/tables/REPORTS_PLAN.he.md): the owner opens them from the
 * venue page, moves between day, week and month, reads the insights, downloads a CSV and prints;
 * a viewer sees the figures without export or guest names; a host is refused. axe at three sizes
 * and in dark mode. Synthetic data only. Screenshots go to test-evidence/tables/reports.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import { sql } from '../stack';
import { asUser, newContext, overflow, seedBusiness, seedVenue, signIn, smallTargets, today, warmUp, watch, type Business } from './fixtures';

test.describe.configure({ mode: 'serial' });
test.setTimeout(300_000);

const OUT = 'test-evidence/tables/reports';
const NAMES = ['דנה לוי', 'יוסי אברהם', 'רותם שמש'];
let biz: Business;
let venue: { id: string; slug: string };

test.beforeAll(async ({ browser }) => {
  await warmUp(browser);
  fs.mkdirSync(OUT, { recursive: true });
  biz = await seedBusiness('ביסטרו הדוחות', 2);
  venue = await seedVenue(biz, { approval: 'auto', tables: 12 });
  await asUser(biz.owner.id, `select public.tables_assign_staff($1,$2,'viewer')`, [venue.id, biz.hosts[1]!.id]);
  const host = biz.hosts[0]!.id;
  const day = today();
  for (const party of [2, 4, 3]) {
    await asUser(host, 'select public.tables_staff_create_reservation($1,$2,$3)', [venue.id, JSON.stringify({ source: 'walk_in', date: day, party, name: `קבוצת בדיקה ${party}`, seatNow: true }), crypto.randomUUID()]);
  }
  let i = 0;
  for (const time of ['20:00', '21:00', '22:00']) {
    await asUser(host, 'select public.tables_staff_create_reservation($1,$2,$3)', [venue.id, JSON.stringify({
      source: 'phone', serviceKey: 'dinner', date: today(1), time, party: 2 + i, name: NAMES[i], phone: `050-77700${10 + i}`,
    }), crypto.randomUUID()]).catch(() => undefined);
    i++;
  }
  // One walk-in finished an hour and twenty minutes after sitting down.
  await sql(`update public.tables_reservations set status = 'completed', seated_at = now() - interval '80 minutes', completed_at = now()
    where id = (select id from public.tables_reservations where venue_id = $1 and source = 'walk_in' order by party_size limit 1)`, [venue.id]);
});

async function open(page: Page, path = `/app/tables/${venue.id}/reports`) {
  await page.goto(path);
  await expect(page.getByRole('heading', { name: 'דוחות', level: 1 })).toBeVisible();
  await expect(page.getByTestId('report-body')).toBeVisible();
}

async function check(page: Page, name: string) {
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
  expect(await overflow(page), `${name}: horizontal overflow`).toEqual([]);
  expect(await smallTargets(page), `${name}: targets under 24px`).toEqual([]);
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`), name).toEqual([]);
}

test('the owner reads the daily, weekly and monthly reports, downloads a CSV and prints', async ({ browser }) => {
  const ctx = await newContext(browser);
  await ctx.addInitScript(() => { (window as unknown as { __printed: number }).__printed = 0; window.print = () => { (window as unknown as { __printed: number }).__printed++; }; });
  const page = await ctx.newPage();
  const problems = watch(page);
  await signIn(page, biz.owner, `/app/tables/${venue.id}`);
  await page.getByRole('link', { name: /דוחות/ }).click();
  await expect(page).toHaveURL(/\/reports/);
  await expect(page.getByTestId('report-body')).toBeVisible();

  // Today: the walk-ins seated now are in the headline and in the shift table.
  await page.getByRole('radio', { name: 'יום' }).click();
  await expect(page).toHaveURL(/kind=day/);
  await expect(page.getByTestId('report-period')).toContainText('עד עכשיו');
  await expect(page.getByTestId('report-headline')).toContainText('היום עד עכשיו הושבו 9 סועדים');
  await expect(page.getByRole('table', { name: 'נתונים לפי משמרת' })).toContainText('3');
  await expect(page.getByRole('button', { name: 'התקופה הבאה' })).toBeDisabled();
  await check(page, 'owner-day-desktop');

  // CSV: Hebrew headers, today's row, and never a guest name or phone.
  await page.getByRole('button', { name: 'ייצוא' }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'CSV לפי יום ומשמרת' }).click()]);
  expect(download.suggestedFilename()).toBe(`formangle-day-${today()}.csv`);
  const csv = fs.readFileSync((await download.path())!, 'utf8');
  expect(csv.charCodeAt(0)).toBe(0xfeff);
  expect(csv).toContain('תאריך,יום,משמרת');
  expect(csv).toContain(today());
  for (const n of [...NAMES, 'קבוצת בדיקה', '050-777']) expect(csv).not.toContain(n);

  // Print (PDF): the browser's print dialog opens.
  await page.getByRole('button', { name: 'ייצוא' }).click();
  await page.getByRole('button', { name: /שמירה כ־PDF/ }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __printed: number }).__printed)).toBe(1);

  // A week back and forth; the month report starts on the first.
  const period = page.getByTestId('report-period');
  await page.getByRole('radio', { name: 'שבוע' }).click();
  await expect(page).toHaveURL(/kind=week/);
  await expect(period).toHaveText(/^\d{1,2}\.\d{1,2}(\.\d{4})?–\d{1,2}\.\d{1,2}\.\d{4}$/);
  const lastWeek = (await period.textContent())!;
  await page.getByRole('button', { name: 'התקופה הקודמת' }).click();
  await expect(period).not.toHaveText(lastWeek);
  await page.getByRole('button', { name: 'לשבוע האחרון' }).click();
  await expect(period).toHaveText(lastWeek);
  await page.getByRole('radio', { name: 'חודש' }).click();
  await expect(period).toHaveText(/^[א-ת]+ \d{4}$/);
  await expect(page.getByTestId('report-body')).toBeVisible();
  await check(page, 'owner-month-desktop');
  expect(problems).toEqual([]);
  await ctx.close();
});

test('the reports read well on a phone and a tablet, light and dark', async ({ browser }) => {
  for (const [size, theme] of [[{ width: 375, height: 812 }, 'light'], [{ width: 768, height: 1024 }, 'light'], [{ width: 375, height: 812 }, 'dark']] as const) {
    const ctx = await newContext(browser, size, true);
    await ctx.addInitScript((t) => { try { localStorage.setItem('fz_tables_theme', t); } catch { /* */ } }, theme);
    const page = await ctx.newPage();
    await signIn(page, biz.owner, `/app/tables/${venue.id}/reports?kind=day`);
    await open(page, `/app/tables/${venue.id}/reports?kind=day`);
    // Phones fold the sections after the first; opening one shows its content.
    if (size.width < 1024) {
      const hours = page.getByTestId('section-hours');
      await expect(hours).toHaveAttribute('aria-expanded', 'false');
      await hours.click();
      await expect(hours).toHaveAttribute('aria-expanded', 'true');
    }
    await check(page, `owner-day-${size.width}-${theme}`);
    await ctx.close();
  }
});

test('a viewer sees the figures without export or guest names; a host is refused', async ({ browser }) => {
  const v = await newContext(browser);
  const vp = await v.newPage();
  await signIn(vp, biz.hosts[1]!, `/app/tables/${venue.id}`);
  await vp.getByRole('link', { name: /דוחות/ }).click();
  await expect(vp.getByTestId('report-body')).toBeVisible();
  await expect(vp.getByRole('button', { name: 'ייצוא' })).toHaveCount(0);
  await expect(vp.getByText('אורחים קבועים')).toHaveCount(0);
  for (const n of NAMES) await expect(vp.getByText(n)).toHaveCount(0);
  await v.close();

  const h = await newContext(browser);
  const hp = await h.newPage();
  await signIn(hp, biz.hosts[0]!, `/app/tables/${venue.id}/reports`);
  await expect(hp.getByRole('alert')).toBeVisible();
  await expect(hp.getByTestId('report-body')).toHaveCount(0);
  await h.close();
});

test('the old analytics address opens the range report', async ({ browser }) => {
  const ctx = await newContext(browser);
  const page = await ctx.newPage();
  await signIn(page, biz.manager, `/app/tables/${venue.id}/analytics`);
  await expect(page).toHaveURL(/\/reports\?kind=range/);
  await expect(page.getByRole('radio', { name: 'טווח' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('report-body')).toBeVisible();
  await ctx.close();
});
