import { describe, expect, it, vi } from 'vitest';
import {
  dismissPushOffer, enablePush, forgetThisDevice, onPushOpen, pushPermission, safeAppPath, shouldOfferPush, syncPush,
} from './push';

describe('a tapped notification opens only the app\'s own screens', () => {
  it('accepts the paths the server writes', () => {
    expect(safeAppPath('/app/tables/0d6b3f0e-1111-4c4c-9999-000000000001/live?date=2026-12-05&r=0d6b3f0e-2222-4c4c-9999-000000000002'))
      .toBe('/app/tables/0d6b3f0e-1111-4c4c-9999-000000000001/live?date=2026-12-05&r=0d6b3f0e-2222-4c4c-9999-000000000002');
    expect(safeAppPath('/app/tables/v/live?date=2026-12-05&view=waitlist')).toBe('/app/tables/v/live?date=2026-12-05&view=waitlist');
    expect(safeAppPath('/app/requests/abc')).toBe('/app/requests/abc');
    expect(safeAppPath('/app')).toBe('/app');
  });

  it('refuses anything else', () => {
    for (const bad of ['https://evil.example/app', '//evil.example/app', '/app//evil.example', '/operator', '/t/venue',
      'javascript:alert(1)', '/app/<script>', '/apps', '/app/x#y', `/app/${'x'.repeat(400)}`, null, 42, undefined]) {
      expect(safeAppPath(bad)).toBeNull();
    }
  });
});

describe('outside the iOS app (the web, and these tests)', () => {
  it('every call is a no-op and nothing is asked', async () => {
    expect(await pushPermission()).toBe('unavailable');
    expect(await enablePush()).toBe('unavailable');
    expect(await shouldOfferPush()).toBe(false);
    await expect(syncPush()).resolves.toBeUndefined();
    await expect(dismissPushOffer()).resolves.toBeUndefined();
    await expect(forgetThisDevice()).resolves.toBeUndefined();
  });

  it('a listener can subscribe and unsubscribe without the native plugin', () => {
    const open = vi.fn();
    const off = onPushOpen(open);
    off();
    expect(open).not.toHaveBeenCalled();
  });
});
