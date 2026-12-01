/**
 * Which pages may call an Edge Function from a browser (the Origin header).
 *
 * The web app has one origin (FORMANGLE_APP_ORIGIN). The iOS app (docs/IOS_APP_STORE_PLAN_2026-12.he.md)
 * runs the same screens in a WKWebView whose origin is Capacitor's fixed capacitor://localhost.
 * Only the functions the app's own screens call accept it: deleting your account (App Review
 * 5.1.1(v)) and invitation / password onboarding. The operator console is not part of the app, so
 * the operator functions keep the web origin alone.
 *
 * The origin check is a guard against other websites, not the credential: every one of these
 * calls also needs a session token or a single-use invitation / recovery token.
 */
export const NATIVE_APP_ORIGIN = 'capacitor://localhost';

export type AllowedOrigins = string | readonly string[] | undefined;

/**
 * The web origin and the iOS app's origin, for the functions the app calls. Without a configured web
 * origin nothing is enforced, exactly as before (local stacks).
 */
export const webAndAppOrigins = (webOrigin: string | undefined): readonly string[] => (webOrigin ? [webOrigin, NATIVE_APP_ORIGIN] : []);

/** True when nothing is configured (local tests) or the request's origin is one of the allowed. */
export function originPermitted(allowed: AllowedOrigins, origin: string | undefined): boolean {
  if (!allowed || (Array.isArray(allowed) && allowed.length === 0)) return true;
  const list: readonly string[] = typeof allowed === 'string' ? [allowed] : allowed;
  return origin !== undefined && list.includes(origin);
}
