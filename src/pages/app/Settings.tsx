import { Database, Download, Palette, RotateCcw, Save, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { useToast } from '../../components/Toast';
import { Badge, Button, Card, FieldLabel, Input, Modal, PageHeader, Spinner, IconTile } from '../../components/ui';
import { ThemeChoice } from '../../tables/theme';
import { useActiveOrg, useRepo, useRepoQuery } from '../../data/store';
import { formatDate, formatNumber } from '../../lib/format';
import { saveText } from '../../lib/files';
import { PaymentConnectors } from './PaymentConnectors';
import { runtimeConfiguration } from '../../production/runtime';
import { TeamCard } from './TeamCard';
import { AccountCard } from './AccountCard';
import { NotificationsCard } from './NotificationsCard';
import { useAccess } from '../../production/access';

interface FormValues {
  name: string;
  tagline: string;
  contactEmail: string;
  primaryColor: string;
}

export function Settings() {
  const org = useActiveOrg();
  const { repo } = useRepo();
  const toast = useToast();
  const navigate = useNavigate();
  const [confirmReset, setConfirmReset] = useState(false);
  const access = useAccess(org.id);
  const [resetting, setResetting] = useState(false);
  const info = useRepoQuery(async (r) => ({ report: await r.storageReport(), members: await r.listMemberships(org.id) }), [org.id]);

  const { register, handleSubmit, reset, watch, setValue, formState } = useForm<FormValues>({
    defaultValues: { name: org.name, tagline: org.tagline, contactEmail: org.contactEmail, primaryColor: org.brand.primaryColor },
  });
  useEffect(() => {
    reset({ name: org.name, tagline: org.tagline, contactEmail: org.contactEmail, primaryColor: org.brand.primaryColor });
  }, [org, reset]);
  const color = watch('primaryColor');

  const onSave = async (v: FormValues) => {
    try {
      await repo.updateOrganization(org.id, {
        name: v.name.trim(),
        tagline: v.tagline.trim(),
        contactEmail: v.contactEmail.trim(),
        brand: { primaryColor: v.primaryColor, logoText: v.name.trim() },
      });
      toast('ההגדרות נשמרו');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'השמירה נכשלה', 'error');
    }
  };

  const exportJson = async () => {
    const data = await repo.exportWorkspace(org.id);
    await saveText(JSON.stringify(data, null, 2), `formangle-${org.slug}-${new Date().toISOString().slice(0, 10)}.json`, 'application/json');
    toast('קובץ הגיבוי נוצר');
  };

  const err = formState.errors;
  const report = info.data?.report;
  const usedPct = report ? Math.min(100, (report.bytes / report.approxQuotaBytes) * 100) : 0;

  // Tables-only staff manage only their own account here.
  if (access === 'tables') return (
    <>
      <PageHeader title="החשבון שלי" description={`גישה לשולחנות של ${org.name}`} />
      <div className="grid max-w-lg gap-6"><Card className="p-5"><ThemeChoice /></Card><NotificationsCard /><AccountCard /></div>
    </>
  );

  return (
    <>
      <PageHeader title="הגדרות" description={`סביבת העבודה ${org.name}`} />
      {/* grid-cols-1 = minmax(0,1fr): a long email in the team card can no longer widen the page on phones. */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="min-w-0 p-5 lg:col-span-2">
          <h2 className="flex items-center gap-2.5 font-semibold"><IconTile icon={Palette} hue="pink" size="sm" /> מותג וסביבת עבודה</h2>
          <form onSubmit={handleSubmit(onSave)} noValidate className="mt-4 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <FieldLabel htmlFor="s-name" required>
                  שם העסק
                </FieldLabel>
                <Input id="s-name" invalid={Boolean(err.name)} {...register('name', { required: 'שדה חובה', maxLength: { value: 40, message: 'עד 40 תווים' } })} />
                {err.name && <p role="alert" className="mt-1 text-xs text-red-600">{err.name.message}</p>}
              </div>
              <div>
                <FieldLabel htmlFor="s-email">אימייל להתראות{runtimeConfiguration.mode === 'demo' ? ' (מדומה)' : ''}</FieldLabel>
                <Input
                  id="s-email"
                  type="email"
                  dir="ltr"
                  className="text-right"
                  invalid={Boolean(err.contactEmail)}
                  {...register('contactEmail', { pattern: { value: /^$|^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: 'אימייל לא תקין' } })}
                />
                {err.contactEmail && <p role="alert" className="mt-1 text-xs text-red-600">{err.contactEmail.message}</p>}
              </div>
            </div>
            <div>
              <FieldLabel htmlFor="s-tag">שורת תיאור</FieldLabel>
              <Input id="s-tag" {...register('tagline', { maxLength: { value: 80, message: 'עד 80 תווים' } })} />
            </div>
            <div>
              <FieldLabel htmlFor="s-color">צבע מותג</FieldLabel>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  id="s-color"
                  type="color"
                  value={/^#[0-9a-fA-F]{6}$/.test(color) ? color : '#E96B3D'}
                  onChange={(e) => setValue('primaryColor', e.target.value, { shouldDirty: true })}
                  className="h-11 w-14 cursor-pointer rounded-xl border border-cloud-300 bg-white p-1"
                />
                <Input aria-label="קוד צבע" dir="ltr" className="max-w-[140px]" invalid={Boolean(err.primaryColor)} {...register('primaryColor', { pattern: { value: /^#[0-9a-fA-F]{6}$/, message: 'פורמט #RRGGBB' } })} />
                <span className="min-w-0 basis-full text-xs text-ink-muted sm:basis-auto">משמש לתהליכים חדשים ולסביבת העבודה.</span>
              </div>
              {err.primaryColor && <p role="alert" className="mt-1 text-xs text-red-600">{err.primaryColor.message}</p>}
            </div>
            <Button type="submit" icon={Save} loading={formState.isSubmitting} disabled={!formState.isDirty}>
              שמירה
            </Button>
          </form>
        </Card>

        <div className="space-y-6">
          {runtimeConfiguration.mode === 'production' ? (
            <TeamCard orgId={org.id} />
          ) : (
          <Card className="p-5">
              <h2 className="flex items-center gap-2.5 font-semibold">
                <IconTile icon={Users} hue="blue" size="sm" /> חברי צוות
              </h2>
              <p className="mt-0.5 text-xs text-ink-muted">{runtimeConfiguration.mode === 'demo' ? 'מדומה — אין התחברות אמיתית בדמו.' : 'חברים פעילים שקיבלו הרשאה לארגון זה.'}</p>
              {info.loading ? (
                <Spinner />
              ) : (
                <ul className="mt-3 space-y-2">
                  {info.data?.members.map((m) => (
                    <li key={m.id} className="flex items-center justify-between rounded-xl bg-cloud px-3 py-2 text-sm">
                      <span>{m.userName}</span>
                      <Badge tone={m.role === 'owner' ? 'dark' : 'neutral'}>{m.role === 'owner' ? 'בעלים' : 'צוות'}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}

          <Card className="p-5">
            <h2 className="flex items-center gap-2.5 font-semibold">
              <IconTile icon={Database} hue="indigo" size="sm" /> {runtimeConfiguration.mode === 'demo' ? 'אחסון מקומי' : 'אחסון מאובטח'}
            </h2>
            {report && (
              <>
                <div className="mt-3 h-2 rounded-full bg-cloud-200" role="meter" aria-valuenow={Math.round(usedPct)} aria-valuemin={0} aria-valuemax={100} aria-label="ניצול אחסון">
                  <div className="h-full rounded-full bg-teal" style={{ width: `${Math.max(2, usedPct)}%` }} />
                </div>
                <p className="mt-1.5 text-xs text-ink-muted">
                  {formatNumber(Math.round(report.bytes / 1024))} KB מתוך כ-5 MB · {formatNumber(report.keys)} מפתחות
                </p>
                {report.warnings.map((w) => (
                  <p key={w} className="mt-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">
                    {w}
                  </p>
                ))}
              </>
            )}
            <ul className="mt-3 list-inside list-disc space-y-1 text-xs leading-relaxed text-ink-muted">
              {runtimeConfiguration.mode === 'demo' ? (
                <>
                  <li>הנתונים נשמרים ב-localStorage של הדפדפן הזה בלבד.</li>
                  <li>אין סנכרון בין מכשירים, דפדפנים או חלון גלישה בסתר.</li>
                  <li>ניקוי נתוני האתר בדפדפן מוחק את כל הנתונים.</li>
                  <li>נוצר {org.createdAt ? formatDate(org.createdAt) : ''} · נתוני הדמו בדיוניים.</li>
                </>
              ) : (
                <>
                  <li>הנתונים נשמרים ב-Supabase ומוגנים באמצעות RLS.</li>
                  <li>טיוטות ותהליכים מסתנכרנים בין מכשירים מורשים.</li>
                  <li>נוצר {org.createdAt ? formatDate(org.createdAt) : ''}.</li>
                </>
              )}
            </ul>
            {runtimeConfiguration.mode === 'demo' && (
              <div className="mt-4 flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" icon={Download} onClick={exportJson}>ייצוא JSON</Button>
                <Button size="sm" variant="danger" icon={RotateCcw} onClick={() => setConfirmReset(true)}>איפוס נתוני הדמו</Button>
              </div>
            )}
          </Card>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        {runtimeConfiguration.mode === 'demo' && <PaymentConnectors />}
        <Card className="p-5"><ThemeChoice /></Card>
        {runtimeConfiguration.mode === 'production' && <NotificationsCard />}
        {runtimeConfiguration.mode === 'production' && <AccountCard />}
      </div>

      <Modal
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        title="איפוס כל נתוני הדמו?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmReset(false)}>
              ביטול
            </Button>
            <Button
              variant="danger"
              loading={resetting}
              onClick={async () => {
                setResetting(true);
                await repo.resetDemoData();
                setResetting(false);
                setConfirmReset(false);
                toast('נתוני הדמו אופסו');
                navigate('/demo');
              }}
            >
              איפוס
            </Button>
          </>
        }
      >
        <p className="text-sm text-ink-muted">כל התהליכים, הבקשות וההגדרות בכל סביבות הדמו יימחקו מהדפדפן וייטענו מחדש לנתוני ההתחלה. מומלץ לייצא JSON לפני כן.</p>
      </Modal>
    </>
  );
}
