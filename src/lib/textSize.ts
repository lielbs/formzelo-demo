/**
 * The iPhone's text size (Settings → Display & Brightness → Text Size, and Accessibility's larger
 * sizes) inside the iOS app. A WKWebView ignores it by default. WebKit reports it through the
 * system font "-apple-system-body" (17px at the default size); the app grows its text by the same
 * ratio with -webkit-text-size-adjust, the mechanism Safari's own text-size control uses. Text
 * grows, layout boxes do not, so the screens are checked at the cap (e2e/mock/ios-layout-audit.mjs,
 * SCALE=1.35). Smaller-than-default settings keep the designed size: the app's text is already at
 * iOS's minimums.
 */
export const TEXT_SCALE_MAX = 1.35;
const IOS_BODY_PX = 17;

/** The scale for a measured -apple-system-body size: 1 to TEXT_SCALE_MAX, in 5% steps. */
export function textScale(bodyPx: number): number {
  if (!Number.isFinite(bodyPx) || bodyPx <= 0) return 1;
  const raw = bodyPx / IOS_BODY_PX;
  return Math.min(TEXT_SCALE_MAX, Math.max(1, Math.round(raw * 20) / 20));
}

/** Measures the system body size and applies it to the page. Call at launch and on return to the app. */
export function applySystemTextSize(): void {
  if (typeof document === 'undefined' || !document.body) return;
  const probe = document.createElement('span');
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;font:-apple-system-body';
  probe.textContent = 'x';
  document.body.appendChild(probe);
  const px = parseFloat(getComputedStyle(probe).fontSize);
  probe.remove();
  const scale = textScale(px);
  const root = document.documentElement;
  root.style.setProperty('--fz-text-scale', String(scale));
  root.style.setProperty('-webkit-text-size-adjust', `${Math.round(scale * 100)}%`);
}
