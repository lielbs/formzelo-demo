import { describe, expect, it, vi } from 'vitest';
import { ACCOUNT_DELETION_CONFIRM, handleAccountDeletion } from '../../supabase/functions/_shared/accountDeletion';
import { handleAccountOnboarding } from '../../supabase/functions/_shared/accountOnboarding';
import { handleOperatorInvitation } from '../../supabase/functions/_shared/operatorInvitation';
import { NATIVE_APP_ORIGIN, originPermitted, webAndAppOrigins } from '../../supabase/functions/_shared/origins';

/**
 * The iOS app calls two Edge Functions from its own WebView origin, capacitor://localhost
 * (docs/IOS_APP_STORE_PLAN_2026-12.he.md, stage 3). Deleting an account from the app is an App Review
 * requirement (5.1.1(v)); without this it answered 403.
 */
const WEB = 'https://formangle.rockstackds.com';
const allowed = webAndAppOrigins(WEB);
const post = (origin: string, body: unknown, token = 'valid.jwt') => new Request('https://example.test/functions/v1/x', {
  method: 'POST',
  headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', origin },
  body: JSON.stringify(body),
});

describe('allowed origins', () => {
  it('are the web app and the iOS app, and nothing is enforced without a configured web origin', () => {
    expect(allowed).toEqual([WEB, 'capacitor://localhost']);
    expect(NATIVE_APP_ORIGIN).toBe('capacitor://localhost');
    expect(webAndAppOrigins(undefined)).toEqual([]);
    expect(webAndAppOrigins('')).toEqual([]);
  });

  it('accept exactly the listed origins', () => {
    expect(originPermitted(allowed, WEB)).toBe(true);
    expect(originPermitted(allowed, 'capacitor://localhost')).toBe(true);
    expect(originPermitted(allowed, 'https://evil.example')).toBe(false);
    expect(originPermitted(allowed, 'capacitor://evil')).toBe(false);
    expect(originPermitted(allowed, undefined)).toBe(false);
    // A single string keeps meaning the web origin alone (the operator functions).
    expect(originPermitted(WEB, 'capacitor://localhost')).toBe(false);
    expect(originPermitted(undefined, 'https://anything.example')).toBe(true);
    expect(originPermitted([], 'https://anything.example')).toBe(true);
  });
});

describe('from the iOS app', () => {
  it('deletes the signed-in account, and still refuses other sites', async () => {
    const deps = { allowedOrigin: allowed, authenticate: vi.fn(async () => ({ userId: 'me' })), prepare: vi.fn(async () => undefined), deleteUser: vi.fn(async () => undefined) };
    const fromApp = await handleAccountDeletion(post(NATIVE_APP_ORIGIN, { confirm: ACCOUNT_DELETION_CONFIRM }), deps);
    expect(fromApp.status).toBe(200);
    expect(fromApp.headers.get('access-control-allow-origin')).toBe(NATIVE_APP_ORIGIN);
    expect(deps.deleteUser).toHaveBeenCalledWith('me');
    expect((await handleAccountDeletion(post('https://evil.example', { confirm: ACCOUNT_DELETION_CONFIRM }), deps)).status).toBe(403);
  });

  it('answers the preflight for the app origin', async () => {
    const deps = { allowedOrigin: allowed, authenticate: vi.fn(), prepare: vi.fn(), deleteUser: vi.fn() };
    const res = await handleAccountDeletion(new Request('https://example.test/f', { method: 'OPTIONS', headers: { origin: NATIVE_APP_ORIGIN } }), deps);
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-origin')).toBe(NATIVE_APP_ORIGIN);
  });

  it('passes the onboarding origin check (the token check is unchanged)', async () => {
    const deps = { allowedOrigin: allowed, target: vi.fn(async () => null), createAccount: vi.fn(), consumeRecovery: vi.fn(async () => null), setPassword: vi.fn() };
    const res = await handleAccountOnboarding(post(NATIVE_APP_ORIGIN, {}), deps);
    expect(res.status).not.toBe(403);
    expect((await handleAccountOnboarding(post('https://evil.example', {}), deps)).status).toBe(403);
  });

  it('cannot reach the operator console functions, which stay on the web', async () => {
    const deps = { allowedOrigin: WEB, authenticate: vi.fn(), createInvitation: vi.fn() };
    const res = await handleOperatorInvitation(post(NATIVE_APP_ORIGIN, {}), deps as unknown as Parameters<typeof handleOperatorInvitation>[1]);
    expect(res.status).toBe(403);
    expect(deps.authenticate).not.toHaveBeenCalled();
  });
});
