import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

/**
 * The iOS shell (docs/IOS_APP_STORE_PLAN_2026-12.he.md). scripts/check-ios-release.mjs guards the
 * native project; these tests guard the parts that live next to the web build.
 */
const read = (path: string) => readFileSync(path, 'utf8');
const value = (source: string, key: string) => source.match(new RegExp(`${key}: '([^']+)'`))?.[1];

describe('native build', () => {
  const native = read('scripts/build-native.mjs');
  const cloudflare = read('scripts/build-cloudflare.mjs');

  it('talks to the same production project as the /live/ web app', () => {
    for (const key of ['VITE_SUPABASE_PROJECT_REF', 'VITE_SUPABASE_URL', 'VITE_SUPABASE_PUBLISHABLE_KEY', 'VITE_FORMANGLE_MODE']) {
      expect(value(native, key), key).toBeTruthy();
      expect(value(native, key), key).toBe(value(cloudflare, key));
    }
  });

  it('builds at the root and builds shared links from the public web address, not the WebView', () => {
    expect(value(native, 'VITE_BASE')).toBe('/');
    expect(native).toMatch(/VITE_PUBLIC_APP_URL: PUBLIC_APP_URL/);
    expect(native).toMatch(/PUBLIC_APP_URL = `\$\{SITE\}\/live`/);
    expect(native).toMatch(/SITE = 'https:\/\/formangle\.rockstackds\.com'/);
  });

  it('is what the iOS project packages, and the app never loads a website', () => {
    const config = read('capacitor.config.ts');
    expect(config).toMatch(new RegExp(`webDir: '${native.match(/OUT_DIR = '([^']+)'/)?.[1]}'`));
    expect(config).not.toMatch(/\burl\s*:/);
    expect(config).toMatch(/appId: 'com\.rockstackds\.formangle'/);
  });
});

describe('native app images', () => {
  // Decodes the PNGs the asset script writes (filter 0, RGB) to prove the "no alpha" rule holds.
  const decode = (path: string) => {
    const png = readFileSync(path);
    const width = png.readUInt32BE(16);
    const colourType = png[25];
    const idat: Buffer[] = [];
    for (let at = 8; at < png.length;) {
      const length = png.readUInt32BE(at);
      const type = png.toString('latin1', at + 4, at + 8);
      if (type === 'IDAT') idat.push(png.subarray(at + 8, at + 8 + length));
      at += 12 + length;
    }
    return { width, colourType, raw: inflateSync(Buffer.concat(idat)), hasTrns: png.includes(Buffer.from('tRNS')) };
  };

  it('ships a 1024px App Store icon without an alpha channel, in the brand navy', () => {
    const { width, colourType, raw, hasTrns } = decode('ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png');
    expect(width).toBe(1024);
    expect(colourType).toBe(2);
    expect(hasTrns).toBe(false);
    expect([...raw.subarray(1, 4)]).toEqual([0x18, 0x21, 0x2d]); // top-left pixel: #18212D, full bleed
  });

  it('ships light and dark launch images on the web splash backgrounds', () => {
    for (const [scheme, rgb] of [['light', [0xf7, 0xf7, 0xf8]], ['dark', [0x0f, 0x14, 0x1b]]] as const) {
      const { width, colourType, raw } = decode(`ios/App/App/Assets.xcassets/Splash.imageset/splash-${scheme}.png`);
      expect(width).toBe(2732);
      expect(colourType).toBe(2);
      expect([...raw.subarray(1, 4)]).toEqual(rgb);
    }
  });
});
