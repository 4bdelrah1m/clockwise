import { useNavigate } from 'react-router-dom';
import { Check, Image, MonitorSmartphone, Moon, Sun, User } from 'lucide-react';
import { SubHeader } from '../../components/ui/PageHeader';
import { ListGroup, ListRow } from '../../components/ui/ListGroup';
import { useSettings } from '../../data/hooks';
import { updateSettings } from '../../data/repositories/settingsRepo';
import type { ThemePreference } from '../../domain/types';
import { useUIStore } from '../../store/ui';
import { t, type TranslationKey } from '../../lib/i18n';
import { haptic } from '../../lib/utils';
import { ConfigPageSkeleton } from './parts';

const OPTIONS: { value: ThemePreference; labelKey: TranslationKey; icon: typeof Moon }[] = [
  { value: 'dark', labelKey: 'theme.dark', icon: Moon },
  { value: 'light', labelKey: 'theme.light', icon: Sun },
  { value: 'system', labelKey: 'theme.system', icon: MonitorSmartphone },
];

export function AppearancePage() {
  const navigate = useNavigate();
  const settings = useSettings();
  const theme = useUIStore((state) => state.theme);
  const setTheme = useUIStore((state) => state.setTheme);
  const pushToast = useUIStore((state) => state.pushToast);

  if (!settings) {
    return (
      <>
        <SubHeader title={t('theme.title')} onBack={() => navigate('/admin')} />
        <ConfigPageSkeleton />
      </>
    );
  }

  async function choose(value: ThemePreference): Promise<void> {
    setTheme(value);
    haptic(6);
    try {
      await updateSettings({ theme: value });
    } catch {
      pushToast(t('common.error'), 'error');
    }
  }

  async function updateProfile(field: 'name' | 'image', value: string): Promise<void> {
    try {
      await updateSettings({ [field]: value });
      pushToast(t('profile.updated'), 'success');
    } catch {
      pushToast(t('common.error'), 'error');
    }
  }

  function handleImageChange(event: React.ChangeEvent<HTMLInputElement>): void {
    const file = event.target?.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (e) => {
        const dataURL = e.target?.result as string;
        // When uploading image, store the data URL
        updateProfile('image', dataURL);
      };
      reader.readAsDataURL(file);
    }
  }

  return (
    <>
      <SubHeader title={t('theme.title')} onBack={() => navigate('/admin')} />
      <div className="space-y-4 px-4 pb-6 pt-4">
        <p className="px-1 text-[13px] leading-5 text-[var(--secondary-label)]">
          {t('theme.description')}
        </p>
        <ListGroup ariaLabel={t('theme.title')}>
          {OPTIONS.map(({ value, labelKey, icon: Icon }) => (
            <ListRow
              key={value}
              icon={<Icon />}
              iconTone={theme === value ? 'accent' : 'gray'}
              title={t(labelKey)}
              onClick={() => {
                void choose(value);
              }}
              accessory={
                theme === value ? (
                  <Check className="h-5 w-5 text-accent" aria-hidden />
                ) : undefined
              }
            />
          ))}
        </ListGroup>

        {/* Profile section */}
        <ListRow
          icon={<User />}
          iconTone="accent"
          title={t('profile.name')}
          subtitle={settings.fullName || t('profile.name.placeholder')}
          onClick={() => {
            const newName = prompt(t('profile.name.prompt'), settings.fullName || '');
            if (newName !== null && newName.trim()) {
              void updateProfile('name', newName.trim());
            }
          }}
        />
        {settings.profileImage && (
          <ListRow
            icon={<Image />}
            iconTone="accent"
            title={t('profile.image')}
            subtitle={t('profile.image.set')}
            onClick={() => {
              const input = document.createElement('input');
              input.type = 'file';
              input.accept = 'image/*';
              input.onchange = ((e: any) => handleImageChange(e)) as any;
              input.click();
            }}
          />
        )}
        {!settings.profileImage && (
          <ListRow
            icon={<Image />}
            iconTone="gray"
            title={t('profile.image')}
            subtitle={t('profile.image.noImage')}
            onClick={() => {
              const input = document.createElement('input');
              input.type = 'file';
              input.accept = 'image/*';
              input.onchange = ((e: any) => handleImageChange(e)) as any;
              input.click();
            }}
          />
        )}
      </div>
    </>
  );
}
