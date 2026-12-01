#!/usr/bin/env node
// Builds the iOS app's own images from the Formangle mark (the same mark as
// scripts/make-ios-assets.mjs and the first-paint splash in index.html):
//   - the App Store icon: 1024×1024, full bleed (iOS rounds the corners), and with NO alpha channel,
//     which App Store Connect rejects at upload;
//   - the launch image in light and dark (2732×2732, Capacitor's Splash.imageset), so opening the app
//     shows the same quiet mark as the web splash and no white flash in dark mode.
//
// Pixels are drawn in a browser canvas and written here as RGB PNGs (colour type 2), so no image
// library is needed and the "no alpha" rule holds by construction.
//
// Usage: node scripts/make-native-assets.mjs   (needs Playwright's Chromium: npx playwright install chromium)
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { chromium } from 'playwright';

const MARK = (rounded) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">`
  + `<rect width="64" height="64" rx="${rounded ? 15 : 0}" fill="#18212D"/>`
  + '<path d="M17 14h31l-6 9H26v7h13l-5.5 8H26v12h-9z" fill="#fff"/><path d="M50 50H34l16-16z" fill="#E96B3D"/></svg>';

const ASSETS = 'ios/App/App/Assets.xcassets';
const SPLASH = 2732;
// The mark's size on the launch image. The storyboard fills the screen with the image (aspect fill),
// so on a 6.9" iPhone one image pixel is about a third of a point: 168 px ≈ the 56 pt web splash mark.
const SPLASH_MARK = 168;
const SCHEMES = { light: '#f7f7f8', dark: '#0f141b' };

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'latin1');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
};

/** RGBA pixels from the canvas -> an RGB PNG (alpha dropped; the canvas is fully opaque anyway). */
export function encodeRgbPng(width, height, rgba) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    const row = y * (width * 3 + 1);
    raw[row] = 0; // filter: none
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const o = row + 1 + x * 3;
      raw[o] = rgba[i]; raw[o + 1] = rgba[i + 1]; raw[o + 2] = rgba[i + 2];
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 2; // colour type: truecolour, no alpha
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

async function draw(page, { size, background, mark, markSize, shadow }) {
  const pixels = await page.evaluate(async ({ size, background, mark, markSize, shadow }) => {
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(mark)}`;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = size; canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, size, size);
    if (shadow) {
      // The web splash's shadow (0 14px 34px -14px rgb(24 33 45 / .55)), scaled to the mark.
      const k = markSize / 56;
      ctx.shadowColor = 'rgba(24, 33, 45, 0.45)';
      ctx.shadowBlur = 24 * k;
      ctx.shadowOffsetY = 10 * k;
    }
    const at = (size - markSize) / 2;
    ctx.drawImage(img, at, at, markSize, markSize);
    // Raw RGBA as one base64 string: tens of megabytes cross the page boundary in seconds this way,
    // where a JSON array of numbers takes minutes.
    const blob = new Blob([ctx.getImageData(0, 0, size, size).data]);
    const dataUrl = await new Promise((resolve) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.readAsDataURL(blob); });
    return dataUrl.slice(dataUrl.indexOf(',') + 1);
  }, { size, background, mark, markSize, shadow });
  return encodeRgbPng(size, size, Buffer.from(pixels, 'base64'));
}

if (process.argv[1]?.endsWith('make-native-assets.mjs')) {
  // CHROMIUM_PATH: use an already installed Chromium when Playwright's own build is missing.
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const page = await browser.newPage();
  await page.setContent('<!doctype html><title>assets</title>');

  writeFileSync(`${ASSETS}/AppIcon.appiconset/AppIcon-512@2x.png`,
    await draw(page, { size: 1024, background: '#18212D', mark: MARK(false), markSize: 1024, shadow: false }));
  for (const [scheme, background] of Object.entries(SCHEMES)) {
    writeFileSync(`${ASSETS}/Splash.imageset/splash-${scheme}.png`,
      await draw(page, { size: SPLASH, background, mark: MARK(true), markSize: SPLASH_MARK, shadow: true }));
  }
  await browser.close();
  console.log('wrote the app icon and the light/dark launch images');
}
