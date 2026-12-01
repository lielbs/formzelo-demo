import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The iOS app layer (docs/IOS_APP_STORE_PLAN_2026-12.he.md, stage 2): what the web does must not
 * change, and what the app does must go through the native bridge.
 */
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
  vi.doUnmock('./native');
});

describe('on the web build', () => {
  it('is never native, keeps localStorage for the session and does nothing on haptics', async () => {
    vi.stubGlobal('window', { Capacitor: { isNativePlatform: () => true } });
    const native = await import('./native');
    expect(native.NATIVE_BUILD).toBe(false);
    // Even a page that looks like it is inside Capacitor stays a web page in the web build.
    expect(native.isNative()).toBe(false);
    expect(native.nativeAuthStorage()).toBeUndefined();
    expect(() => native.haptic('success')).not.toThrow();
  });

  it('builds shared links from its own address', async () => {
    vi.stubGlobal('window', { location: { origin: 'https://formangle.rockstackds.com' } });
    const links = await import('./links');
    expect(links.PUBLIC_APP_URL).toBe('');
    expect(links.publicFlowUrl('bloom')).toBe('https://formangle.rockstackds.com/f/bloom');
  });
});

describe('in the iOS app build', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_NATIVE', '1');
    vi.stubEnv('VITE_PUBLIC_APP_URL', 'https://formangle.rockstackds.com/live/');
  });

  it('builds shared links from the public web address, never capacitor://localhost', async () => {
    vi.stubGlobal('window', { location: { origin: 'capacitor://localhost' } });
    const links = await import('./links');
    expect(links.publicBaseUrl()).toBe('https://formangle.rockstackds.com/live');
    expect(links.publicFlowUrl('bloom', 'r1')).toBe('https://formangle.rockstackds.com/live/f/bloom?r=r1');
  });

  it('is native only inside the Capacitor shell', async () => {
    vi.stubGlobal('window', {});
    expect((await import('./native')).isNative()).toBe(false);
    vi.resetModules();
    vi.stubGlobal('window', { Capacitor: { isNativePlatform: () => true } });
    const native = await import('./native');
    expect(native.NATIVE_BUILD).toBe(true);
    expect(native.isNative()).toBe(true);
    expect(native.nativeAuthStorage()).toEqual({ getItem: expect.any(Function), setItem: expect.any(Function), removeItem: expect.any(Function) });
  });
});

describe('files in the app', () => {
  const bridge = { shareFile: vi.fn(async () => true), printPage: vi.fn(async () => true), printHtml: vi.fn(async () => true), shareLink: vi.fn(async () => true) };
  beforeEach(() => {
    Object.values(bridge).forEach((f) => f.mockClear());
    vi.doMock('./native', () => ({ isNative: () => true, nativeBridge: async () => bridge, haptic: vi.fn() }));
  });

  it('hands files to the share sheet instead of a download link the WebView would ignore', async () => {
    const files = await import('./files');
    await files.saveText('a,b\n1,2', 'report.csv', 'text/csv;charset=utf-8');
    expect(bridge.shareFile).toHaveBeenCalledTimes(1);
    const [blob, name] = bridge.shareFile.mock.calls[0] as unknown as [Blob, string];
    expect(name).toBe('report.csv');
    expect(await blob.text()).toBe('a,b\n1,2');
    expect(files.canShareLink()).toBe(true);
  });

  it('prints through the system print sheet, preparing the print layout around it', async () => {
    const events: string[] = [];
    const target = new EventTarget();
    for (const type of ['beforeprint', 'afterprint']) target.addEventListener(type, () => events.push(type));
    vi.stubGlobal('window', target);
    const files = await import('./files');
    await files.printScreen('Formangle · דוח יומי');
    expect(bridge.printPage).toHaveBeenCalledWith('Formangle · דוח יומי');
    expect(events).toEqual(['beforeprint', 'afterprint']);
    await files.printDocument('<html></html>', 'QR');
    expect(bridge.printHtml).toHaveBeenCalledWith('<html></html>', 'QR');
  });
});

describe('file names for iOS', () => {
  it('keeps Hebrew and the extension, drops separators and control characters', async () => {
    const { safeFileName } = await import('./native');
    expect(safeFileName('דוח יומי 2026-12-01.csv')).toBe('דוח יומי 2026-12-01.csv');
    expect(safeFileName('a/b\\c:d\u0007.svg')).toBe('a-b-c-d-.svg');
    expect(safeFileName('')).toBe('formangle');
  });
});
