import { useId, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Field, SelectInput, TextInput } from '../../components/ui/Field';
import { ListSectionLabel } from '../../components/ui/ListGroup';
import { Switch } from '../../components/ui/Switch';
import { t } from '../../lib/i18n';

export function FormSection({
  title,
  footer,
  children,
}: {
  title?: string;
  footer?: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-2">
      {title && <ListSectionLabel>{title}</ListSectionLabel>}
      <Card className="space-y-4">{children}</Card>
      {footer && (
        <p className="px-4 text-[12px] leading-[1.45] text-[var(--tertiary-label)]">{footer}</p>
      )}
    </section>
  );
}

export function NumberField({
  label,
  value,
  onChange,
  unit,
  hint,
  error,
  step,
  inputMode = 'decimal',
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  unit?: string;
  hint?: string;
  error?: string;
  step?: string;
  inputMode?: 'text' | 'decimal' | 'numeric';
  placeholder?: string;
}) {
  const id = useId();
  return (
    <Field label={label} hint={hint} error={error} htmlFor={id}>
      <div className="relative">
        <TextInput
          id={id}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          inputMode={inputMode}
          step={step}
          placeholder={placeholder}
          invalid={Boolean(error)}
          className={unit ? 'pe-12 tabular' : 'tabular'}
          autoComplete="off"
        />
        {unit && (
          <span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-[13px] font-medium text-[var(--tertiary-label)]">
            {unit}
          </span>
        )}
      </div>
    </Field>
  );
}

export function TextField({
  label,
  value,
  onChange,
  hint,
  error,
  placeholder,
  inputMode,
  maxLength,
  type = 'text',
  autoComplete = 'off',
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  error?: string;
  placeholder?: string;
  inputMode?: 'text' | 'numeric' | 'decimal';
  maxLength?: number;
  type?: 'text' | 'password' | 'date';
  autoComplete?: string;
}) {
  const id = useId();
  return (
    <Field label={label} hint={hint} error={error} htmlFor={id}>
      <TextInput
        id={id}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        inputMode={inputMode}
        maxLength={maxLength}
        invalid={Boolean(error)}
        autoComplete={autoComplete}
      />
    </Field>
  );
}

export interface SelectOption {
  value: string;
  label: string;
}

export function SelectField({
  label,
  value,
  onChange,
  options,
  hint,
  error,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  hint?: string;
  error?: string;
}) {
  const id = useId();
  return (
    <Field label={label} hint={hint} error={error} htmlFor={id}>
      <SelectInput id={id} value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </SelectInput>
    </Field>
  );
}

export function ToggleRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <label htmlFor={id} className="block text-[15px] font-medium leading-5 text-label">
          {label}
        </label>
        {hint && (
          <p className="mt-0.5 text-[12px] leading-4 text-[var(--tertiary-label)]">{hint}</p>
        )}
      </div>
      <Switch id={id} checked={checked} onChange={onChange} label={label} />
    </div>
  );
}

export function ConfigPageSkeleton() {
  return (
    <div className="flex flex-col items-center gap-3 py-24 text-[var(--secondary-label)]">
      <Loader2 className="h-6 w-6 animate-spin" aria-hidden />
      <p className="text-[14px]">{t('common.loading')}</p>
    </div>
  );
}
