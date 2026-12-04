/**
 * Settings → התראות, in the iOS app only (src/lib/push.ts). Shows whether iOS lets the app notify,
 * offers to turn it on (or opens iOS Settings once it was refused), and one switch per kind the person
 * can receive: Tables kinds only for those who open a venue, requests only for those who see them.
 */
import { Bell, BellOff, Settings2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useToast } from '../../components/Toast';
import { Button, Card, Spinner, IconTile } from '../../components/ui';
import {
  enablePush, loadPushSettings, openPushSettings, pushPermission, setPushPreference,
  type PushKind, type PushPermission, type PushSettings,
} from '../../lib/push';
import { NATIVE_BUILD } from '../../lib/native';

const KINDS: { kind: PushKind; label: string; hint: string; scope: 'tables' | 'requests' }[] = [
  { kind: 'booking_new', label: 'הזמנה חדשה', hint: 'אורח הזמין שולחן באתר', scope: 'tables' },
  { kind: 'booking_changed', label: 'ביטול או שינוי', hint: 'אורח ביטל או שינה הזמנה', scope: 'tables' },
  { kind: 'waitlist', label: 'רשימת המתנה', hint: 'אורח הצטרף לרשימה באתר', scope: 'tables' },
  { kind: 'requests', label: 'בקשה חדשה', hint: 'לקוח שלח טופס', scope: 'requests' },
];

function NotificationsCardInApp() {
  const toast = useToast();
  const [permission, setPermission] = useState<PushPermission | null>(null);
  const [settings, setSettings] = useState<PushSettings | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setPermission(await pushPermission());
    try { setSettings(await loadPushSettings()); } catch { setSettings(null); }
  }, []);
  useEffect(() => {
    void load();
    // Back from iOS Settings: show what changed there.
    const onVisible = () => { if (document.visibilityState === 'visible') void pushPermission().then(setPermission); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [load]);

  const turnOn = async () => {
    setBusy('on');
    try {
      const p = await enablePush();
      setPermission(p);
      if (p === 'granted') { toast('ההתראות פועלות באייפון הזה'); setSettings(await loadPushSettings()); }
    } catch {
      toast('לא הצלחנו להפעיל התראות. נסו שוב.', 'error');
    }
    setBusy(null);
  };

  const toggle = async (kind: PushKind, enabled: boolean) => {
    setBusy(kind);
    try { setSettings(await setPushPreference(kind, enabled)); } catch (e) { toast(e instanceof Error ? e.message : 'השמירה נכשלה', 'error'); }
    setBusy(null);
  };

  const kinds = KINDS.filter((k) => !settings || settings[k.scope]);

  return (
    <Card className="p-5">
      <h2 className="flex items-center gap-2.5 font-semibold"><IconTile icon={Bell} hue="red" size="sm" /> התראות</h2>

      {permission === null && <div className="mt-4"><Spinner /></div>}

      {permission === 'unavailable' && (
        <p className="mt-2 text-sm text-ink-muted">התראות זמינות באפליקציה לאייפון.</p>
      )}

      {permission === 'prompt' && (
        <>
          <p className="mt-2 text-sm text-ink-muted">קבלו הודעה על הזמנה חדשה, ביטול, רשימת המתנה ובקשה חדשה, גם כשהאפליקציה סגורה. בלי שמות ובלי טלפונים על מסך הנעילה.</p>
          <Button className="mt-4" size="sm" icon={Bell} onClick={() => void turnOn()} disabled={busy !== null}>הפעלת התראות</Button>
        </>
      )}

      {permission === 'denied' && (
        <>
          <p className="mt-2 flex items-start gap-2 text-sm text-ink-muted"><BellOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />ההתראות כבויות בהגדרות של האייפון. כדי לקבל אותן, הפעילו אותן שם.</p>
          <Button className="mt-4" size="sm" variant="secondary" icon={Settings2} onClick={openPushSettings}>פתיחת הגדרות האייפון</Button>
        </>
      )}

      {(permission === 'granted' || permission === 'unavailable') && settings && (
        <ul className="mt-3 divide-y divide-cloud-200" aria-label="סוגי התראות">
          {kinds.map((k) => (
            <li key={k.kind}>
              <label className="flex min-h-[52px] cursor-pointer items-center justify-between gap-4 py-2">
                <span>
                  <span className="block text-[15px] font-medium">{k.label}</span>
                  <span className="block text-xs text-ink-muted">{k.hint}</span>
                </span>
                <input type="checkbox" role="switch" className="fz-switch shrink-0"
                  checked={settings.preferences[k.kind]} disabled={busy !== null || permission !== 'granted'}
                  onChange={(e) => void toggle(k.kind, e.target.checked)} />
              </label>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export const NotificationsCard = NATIVE_BUILD ? NotificationsCardInApp : () => null;
