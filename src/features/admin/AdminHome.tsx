import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { useSettings } from '../../data/hooks';
import { updateSettings } from '../../data/repositories/settingsRepo';
import { getDataStats } from '../../data/backup';
import { useUIStore } from '../../store/ui';
import { useSecurityStore } from '../../store/security';
import { t, type TranslationKey } from '../../lib/i18n';
import { PageHeader, IconButton } from '../../components/ui/PageHeader';
import { ListGroup, ListRow, ListSectionLabel } from '../../components/ui/ListGroup';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { ShieldCheck, Lock, DatabaseBackup, SunMoon, Languages, House, CalendarDays, CalendarClock, User } from 'lucide-react';

export function AdminHome() {
  const navigate = useNavigate();
  const settings = useSettings();
  const theme = useUIStore((state) => state.theme);
  const lock = useSecurityStore((state) => state.lock);
  const stats = useLiveQuery(() => getDataStats(), []);

  const hasPin = Boolean(settings?.pinHash && settings?.pinSalt);
  const themeLabelKey: TranslationKey =
    theme === 'light' ? 'theme.light' : theme === 'system' ? 'theme.system' : 'theme.dark';

  return (
    <>
      <PageHeader
        title={t('admin.title')}
        subtitle={t('admin.subtitle')}
        right={
          hasPin ? (
            <IconButton label={t('admin.lockNow')} onClick={() => lock()}>
              <Lock className="h-[19px] w-[19px]" aria-hidden />
            </IconButton>
          ) : undefined
        }
      />

      <div className="space-y-6 px-4">
        {settings && !hasPin && (
          <Card className="flex items-center gap-3 border-[var(--orange-soft)] bg-[var(--orange-soft)]">
            <ShieldCheck className="h-5 w-5 shrink-0 text-orange" aria-hidden />
            <p className="min-w-0 flex-1 text-[13px] font-medium leading-5 text-label">
              {t('admin.noPinBanner')}
            </p>
            <Button size="sm" variant="primary" onClick={() => navigate('/admin/security')}>
              {t('admin.setPinAction')}
            </Button>
          </Card>
        )}

        <section>
          <ListSectionLabel>{t('admin.group.security')}</ListSectionLabel>
          <ListGroup ariaLabel={t('admin.group.security')}>
            <ListRow
              icon={<ShieldCheck />}
              iconTone={hasPin ? 'green' : 'orange'}
              title={t('admin.pin.title')}
              subtitle={hasPin ? t('admin.pinEnabled') : t('admin.pin.none')}
              chevron
              onClick={() => navigate('/admin/security')}
            />
          </ListGroup>
        </section>

        <section>
          <ListSectionLabel>{t('admin.group.schedule')}</ListSectionLabel>
          <ListGroup ariaLabel={t('admin.group.schedule')}>
            <ListRow
              icon={<House />}
              iconTone="purple"
              title={t('admin.jobs')}
              subtitle={t('admin.jobs.sub')}
              chevron
              onClick={() => navigate('/admin/jobs')}
            />
            <ListRow
              icon={<CalendarDays />}
              iconTone="yellow"
              title={t('admin.holidays')}
              subtitle={t('admin.holidays.sub')}
              chevron
              onClick={() => navigate('/admin/holidays')}
            />
            <ListRow
              icon={<CalendarClock />}
              iconTone="orange"
              title={t('admin.leaves')}
              subtitle={t('admin.leaves.sub')}
              chevron
              onClick={() => navigate('/admin/leaves')}
            />
          </ListGroup>
        </section>

        <section>
          <ListSectionLabel>{t('admin.group.data')}</ListSectionLabel>
          <ListGroup ariaLabel={t('admin.group.data')}>
            <ListRow
              icon={<DatabaseBackup />}
              iconTone="accent"
              title={t('admin.dataTools')}
              subtitle={t('admin.dataTools.sub')}
              chevron
              onClick={() => navigate('/admin/data')}
            />
          </ListGroup>
        </section>

        <section>
          <ListSectionLabel>{t('admin.group.app')}</ListSectionLabel>
          <ListGroup ariaLabel={t('admin.group.app')}>
            <ListRow
              icon={<SunMoon />}
              iconTone="purple"
              title={t('admin.theme')}
              subtitle={t('admin.theme.sub')}
              value={t(themeLabelKey)}
              chevron
              onClick={() => navigate('/admin/appearance')}
            />
            <ListRow
              icon={<Languages />}
              iconTone="gray"
              title={t('admin.language')}
              subtitle={t('admin.language.sub')}
              value="English"
            />
          </ListGroup>
        </section>

        {settings && (
          <section>
            <ListGroup ariaLabel="Profile">
              <ListRow
                icon={<User />}
                iconTone="accent"
                title="Profile Name"
                subtitle={settings.fullName || 'No name set'}
                onClick={() => {
                  const newName = prompt('Enter your name', settings.fullName || '');
                  if (newName !== null && newName.trim()) {
                    void updateSettings({ fullName: newName.trim() });
                  }
                }}
              />
            </ListGroup>
          </section>
        )}

        <footer className="space-y-1 pb-2 text-center">
          <p className="text-[12px] text-[var(--tertiary-label)]">
            {settings
              ? `${settings.baseSalary.toLocaleString(settings.locale)} ${settings.currency} · ${settings.locale}`
              : ''}
          </p>
          {stats && (
            <p className="text-[12px] text-[var(--tertiary-label)]">
              {t('admin.data.storage', { days: stats.days, snapshots: stats.snapshots })}
            </p>
          )}
          <p className="text-[12px] text-[var(--tertiary-label)]">{t('admin.footer')}</p>
        </footer>
      </div>
    </>
  );
}