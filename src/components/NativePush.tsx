/**
 * The iOS app's push notifications on screen (src/lib/push.ts): opens what a tapped notification
 * points to, keeps this iPhone registered for whoever is signed in, and, once after the first
 * sign-in, explains what will be sent before iOS asks. Renders nothing in the web build.
 */
import { BellRing, CalendarCheck2, ClipboardList, Inbox, Lock } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';
import { NATIVE_BUILD } from '../lib/native';
import { dismissPushOffer, enablePush, onPushOpen, shouldOfferPush, syncPush } from '../lib/push';
import { Button, Modal } from './ui';

function NativePushInApp() {
  const { state } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const userId = state.kind === 'authenticated' ? state.userId : null;
  const [offer, setOffer] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => onPushOpen((path) => navigate(path)), [navigate]);

  useEffect(() => {
    if (!userId) return;
    void syncPush().catch(() => undefined);
    let live = true;
    void shouldOfferPush().then((v) => { if (live) setOffer(v); }).catch(() => undefined);
    return () => { live = false; };
  }, [userId]);

  if (!offer || !userId || !pathname.startsWith('/app')) return null;

  const close = () => { setOffer(false); void dismissPushOffer(); };
  const allow = async () => {
    setBusy(true);
    try { await enablePush(); } catch { /* iOS said no or APNs is unreachable: settings can retry */ }
    setBusy(false);
    setOffer(false);
  };

  return (
    <Modal open onClose={close} title="התראות לאייפון"
      footer={(
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={close} disabled={busy}>לא עכשיו</Button>
          <Button icon={BellRing} onClick={() => void allow()} disabled={busy}>{busy ? 'רגע…' : 'הפעלת התראות'}</Button>
        </div>
      )}>
      <div className="grid gap-4">
        <p className="text-[15px] leading-relaxed">
          נעדכן אתכם מיד כשמשהו קורה, גם כשהאפליקציה סגורה:
        </p>
        <ul className="grid gap-3 text-sm">
          <li className="flex items-start gap-3"><CalendarCheck2 className="mt-0.5 h-5 w-5 shrink-0 text-orange-600" aria-hidden />הזמנה חדשה, ביטול או שינוי של אורח</li>
          <li className="flex items-start gap-3"><ClipboardList className="mt-0.5 h-5 w-5 shrink-0 text-orange-600" aria-hidden />אורח שהצטרף לרשימת ההמתנה</li>
          <li className="flex items-start gap-3"><Inbox className="mt-0.5 h-5 w-5 shrink-0 text-orange-600" aria-hidden />בקשה חדשה מטופס</li>
          <li className="flex items-start gap-3 text-ink-muted"><Lock className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />בלי שמות ובלי טלפונים על מסך הנעילה</li>
        </ul>
        <p className="text-sm text-ink-muted">אפשר לבחור מה לקבל, או לכבות הכול, בהגדרות ← התראות.</p>
      </div>
    </Modal>
  );
}

export const NativePush = NATIVE_BUILD ? NativePushInApp : () => null;
