// Builds the iPhone home-screen assets in public/: a full-bleed 180px icon (iOS rounds the corners
// itself, so transparent corners would show black) and launch screens for current iPhones in light
// and dark, matching the first-paint splash in index.html so opening the app has no white flash.
//
// Usage: node scripts/make-ios-assets.mjs   (writes public/apple-touch-icon.png and public/splash/*,
// and prints the <link rel="apple-touch-startup-image"> tags that index.html carries).
// Needs a Playwright WebKit or Chromium build; set WEBKIT_PATH when the bundled one is missing.
import { mkdirSync } from 'node:fs';
import { chromium, webkit } from 'playwright';

const MARK = (size, rounded) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}">`
  + `<rect width="64" height="64" rx="${rounded ? 15 : 0}" fill="#18212D"/>`
  + '<path d="M17 14h31l-6 9H26v7h13l-5.5 8H26v12h-9z" fill="#fff"/><path d="M50 50H34l16-16z" fill="#E96B3D"/></svg>';

// Portrait CSS size and pixel ratio of each iPhone family (largest first).
const PHONES = [
  [440, 956, 3], [430, 932, 3], [428, 926, 3], [414, 896, 2], [402, 874, 3],
  [393, 852, 3], [390, 844, 3], [375, 812, 3], [375, 667, 2],
];
const SCHEMES = { light: '#f7f7f8', dark: '#0f141b' };

const launch = process.env.WEBKIT_PATH ? webkit.launch({ executablePath: process.env.WEBKIT_PATH }) : chromium.launch();
const browser = await launch;
mkdirSync('public/splash', { recursive: true });

const icon = await browser.newPage({ viewport: { width: 180, height: 180 } });
await icon.setContent(`<style>*{margin:0}body{width:180px;height:180px}</style>${MARK(180, false)}`);
await icon.screenshot({ path: 'public/apple-touch-icon.png', omitBackground: false });
await icon.close();

const tags = [];
for (const [w, h, dpr] of PHONES) {
  for (const [scheme, bg] of Object.entries(SCHEMES)) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
    await page.setContent(`<style>*{margin:0}body{width:${w}px;height:${h}px;display:flex;align-items:center;justify-content:center;background:${bg}}`
      + 'svg{border-radius:15px;box-shadow:0 14px 34px -14px rgb(24 33 45 / .55)}</style>' + MARK(56, true));
    const file = `splash/iphone-${w * dpr}x${h * dpr}-${scheme}.png`;
    await page.screenshot({ path: `public/${file}` });
    await page.close();
    tags.push(`    <link rel="apple-touch-startup-image" href="/${file}" media="(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${dpr}) and (orientation: portrait) and (prefers-color-scheme: ${scheme})" />`);
  }
}
await browser.close();
console.log(tags.join('\n'));
