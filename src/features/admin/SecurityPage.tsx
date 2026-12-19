import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, Save, ShieldCheck, Trash2 } from 'lucide-react';
import { SubHeader } from '../../components/ui/PageHeader';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Sheet } from '../../components/ui/Sheet';
import { useSettings } from '../../data/hooks';
import { updateSettings } from '../../data/repositories/settingsRepo';
import { hashPin, isValidPin, PIN_ITERATIONS, verifyPin } from '../../lib/crypto';
import { t, type TranslationKey } from '../../lib/i18n';
import { errorMessage } from '../../lib/utils';
import { useUIStore } from '../../store/ui';
import { useSecurityStore } from '../../store/security';
import { ConfigPageSkeleton, FormSection, TextField } from './parts';

interface PinErrors {
  current?: TranslationKey;
  next?: TranslationKey;
  confirm?: TranslationKey;
}

export function SecurityPage() {
  const navigate = useNavigate();
  const settings = useSettings();
  const pushToast = useUIStore((state) => state.pushToast);
  const lock = useSecurityStore((state) => state.lock);

  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [errors, setErrors] = useState<PinErrors>({});
  const [saving, setSaving] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [removing, setRemoving] = useState(false);

  if (!settings) {
    return (
      <>
        <SubHeader title={t('admin.pin.title')} onBack={() => navigate('/admin')} />
        <ConfigPageSkeleton />
      </>
    );
  }

  const hasPin = Boolean(settings.pinHash && settings.pinSalt);

  function digitsOnly(value: string): string {
    return value.replace(/\D/g, '').slice(0, 6);
  }

  async function handleSave(): Promise<void> {
    const nextErrors: PinErrors = {};
    if (!isValidPin(newPin)) nextErrors.next = 'admin.pin.invalid';
    if (newPin !== confirmPin) nextErrors.confirm = 'admin.pin.mismatch';

    if (hasPin) {
      if (!isValidPin(currentPin)) {
        nextErrors.current = 'admin.pin.invalid';
      } else {
        const valid = await verifyPin(currentPin, {
          hash: settings?.pinHash ?? '',
          salt: settings?.pinSalt ?? '',
          iterations: settings?.pinIterations ?? PIN_ITERATIONS,
        });
        if (!valid) nextErrors.current = 'admin.pin.wrongCurrent';
      }
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSaving(true);
    try {
      const hashed = await hashPin(newPin, PIN_ITERATIONS);
      await updateSettings({
        pinHash: hashed.hash,
        pinSalt: hashed.salt,
        pinIterations: hashed.iterations,
        pinLength: newPin.length,
      });
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      setErrors({});
      pushToast(t('admin.pin.updated'), 'success');
    } catch (error) {
      pushToast(errorMessage(error), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleRemove(): Promise<void> {
    setRemoving(true);
    try {
      await updateSettings({ pinHash: null, pinSalt: null, pinLength: null });
      setRemoveOpen(false);
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      setErrors({});
      pushToast(t('admin.pin.removed'), 'success');
    } catch (error) {
      pushToast(errorMessage(error), 'error');
    } finally {
      setRemoving(false);
    }
  }

  return (
    <>
      <SubHeader title={t('admin.pin.title')} onBack={() => navigate('/admin')} />

      <div className="space-y-5 px-4 pb-6 pt-4">
        <Card className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--green-soft)] text-green" aria-hidden>
            <ShieldCheck className="h-5 w-5" />
          </span>
          <div className="space-y-1">
            <p className="text-[14px] font-semibold text-label">
              {hasPin ? t('admin.pinEnabled') : t('admin.pin.none')}
            </p>
            <p className="text-[12.5px] leading-5 text-[var(--secondary-label)]">
              {t('admin.pin.hint')} {t('admin.pin.autoLock')}
            </p>
          </div>
        </Card>

        <FormSection title={hasPin ? t('admin.pin.change') : t('admin.pin.set')}>
          {hasPin && (
            <TextField
              label={t('admin.pin.current')}
              value={currentPin}
              onChange={(value) => {
                setCurrentPin(digitsOnly(value));
                setErrors((previous) => ({ ...previous, current: undefined }));
              }}
              type="password"
              inputMode="numeric"
              maxLength={6}
              error={errors.current ? t(errors.current) : undefined}
              autoComplete="current-password"
            />
          )}
          <TextField
            label={t('admin.pin.new')}
            value={newPin}
            onChange={(value) => {
              setNewPin(digitsOnly(value));
              setErrors((previous) => ({ ...previous, next: undefined, confirm: undefined }));
            }}
            type="password"
            inputMode="numeric"
            maxLength={6}
            error={errors.next ? t(errors.next) : undefined}
            hint={t('admin.pin.hint')}
          />
          <TextField
            label={t('admin.pin.confirm')}
            value={confirmPin}
            onChange={(value) => {
              setConfirmPin(digitsOnly(value));
              setErrors((previous) => ({ ...previous, confirm: undefined }));
            }}
            type="password"
            inputMode="numeric"
            maxLength={6}
            error={errors.confirm ? t(errors.confirm) : undefined}
          />
          <Button
            variant="primary"
            fullWidth
            loading={saving}
            icon={<Save className="h-4 w-4" aria-hidden />}
            onClick={() => {
              void handleSave();
            }}
          >
            {hasPin ? t('admin.pin.change') : t('admin.pin.set')}
          </Button>
        </FormSection>

        {hasPin && (
          <div className="space-y-2.5">
            <Button
              variant="secondary"
              size="lg"
              fullWidth
              icon={<Lock className="h-4 w-4" aria-hidden />}
              onClick={() => lock()}
            >
              {t('admin.lockNow')}
            </Button>
            <Button
              variant="danger"
              size="lg"
              fullWidth
              icon={<Trash2 className="h-4 w-4" aria-hidden />}
              onClick={() => setRemoveOpen(true)}
            >
              {t('admin.pin.remove')}
            </Button>
          </div>
        )}
      </div>

      <Sheet
        open={removeOpen}
        onClose={() => setRemoveOpen(false)}
        title={t('admin.pin.removeConfirm')}
        description={t('admin.pin.removeBody')}
      >
        <div className="space-y-2.5 pb-2 pt-1">
          <Button
            variant="danger"
            size="lg"
            fullWidth
            loading={removing}
            onClick={() => {
              void handleRemove();
            }}
          >
            {t('admin.pin.remove')}
          </Button>
          <Button variant="ghost" size="lg" fullWidth disabled={removing} onClick={() => setRemoveOpen(false)}>
            {t('common.cancel')}
          </Button>
        </div>
      </Sheet>
    </>
  );
}
