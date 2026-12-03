/**
 * One-time card for staff on an iPhone or iPad in Safari: how to put Formangle on the home screen,
 * where it opens full screen like an app. iOS has no install prompt, so this is the only way to
 * know. Shown once; "לא עכשיו" or "הבנתי" hides it for good on this device. Never inside the
 * installed app, never on other devices.
 */
import { PlusSquare, Share, X } from 'lucide-react';
import { useState } from 'react';
import { appHref } from '../lib/links';
import { isInstalledApp } from './PullToRefresh';
import { NATIVE_BUILD } from '../lib/native';

const KEY = 'fz_install_card_v1';

export function isAppleTouch(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  // iPadOS reports a Mac; touch points tell them apart.
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

function seen(): boolean {
  try { return localStorage.getItem(KEY) === '1'; } catch { return true; }
}

export function InstallCard() {
  const [hidden, setHidden] = useState(() => NATIVE_BUILD || !isAppleTouch() || isInstalledApp() || seen());
  if (hidden) return null;
  const close = () => {
    try { localStorage.setItem(KEY, '1'); } catch { /* private mode: hidden for this visit */ }
    setHidden(true);
  };
  return (
    <section aria-labelledby="fz-install-title" className="fz-install relative mb-6 overflow-hidden rounded-2xl border border-cloud-200 bg-white p-4 shadow-card">
      <button type="button" onClick={close} aria-label="לא עכשיו" className="absolute end-1.5 top-1.5 inline-flex h-11 w-11 items-center justify-center rounded-full text-ink-muted hover:bg-cloud">
        <X className="h-5 w-5" aria-hidden />
      </button>
      <div className="flex items-start gap-3 pe-10">
        <img src={appHref('/apple-touch-icon.png')} alt="" width={52} height={52} className="h-[52px] w-[52px] shrink-0 rounded-[12px] shadow-sm" />
        <div className="min-w-0">
          <h2 id="fz-install-title" className="text-[17px] font-semibold leading-snug text-ink">Formangle על מסך הבית</h2>
          <p className="mt-0.5 text-[15px] leading-snug text-ink-muted">נפתח במסך מלא כמו אפליקציה, בלי שורת הכתובת.</p>
        </div>
      </div>
      <ol className="mt-4 space-y-2.5 text-[15px] text-ink">
        <li className="flex items-center gap-2.5">
          <span className="fz-install-step">1</span>
          <span>מקישים על <Share className="mx-0.5 inline h-[18px] w-[18px] align-[-3px] text-sky-700" aria-hidden /><span className="font-semibold">שיתוף</span> בסרגל של Safari</span>
        </li>
        <li className="flex items-center gap-2.5">
          <span className="fz-install-step">2</span>
          <span>בוחרים <PlusSquare className="mx-0.5 inline h-[18px] w-[18px] align-[-3px]" aria-hidden /><span className="font-semibold">הוספה למסך הבית</span></span>
        </li>
      </ol>
      <div className="mt-4 flex gap-2">
        <button type="button" onClick={close} className="h-11 flex-1 rounded-xl bg-midnight text-[15px] font-semibold text-white">הבנתי</button>
        <button type="button" onClick={close} className="h-11 flex-1 rounded-xl text-[15px] font-medium text-ink-muted hover:bg-cloud">לא עכשיו</button>
      </div>
    </section>
  );
}
