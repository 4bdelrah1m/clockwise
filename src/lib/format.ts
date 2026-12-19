import { format, isValid, parseISO } from 'date-fns';
import { fromDateKey } from '../domain/dates';
import type { RoundingRule } from '../domain/types';

/** Format a monetary amount using the configured currency and locale. */
export function formatMoney(
  amount: number,
  currency: string,
  locale: string,
  options: { compact?: boolean; signed?: boolean } = {},
): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  try {
    const formatter = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: options.compact ? 0 : 2,
      maximumFractionDigits: options.compact ? 0 : 2,
      signDisplay: options.signed ? 'exceptZero' : 'auto',
    });
    return formatter.format(options.compact ? Math.round(safeAmount) : safeAmount);
  } catch {
    const n = new Intl.NumberFormat(locale, {
      minimumFractionDigits: options.compact ? 0 : 2,
      maximumFractionDigits: options.compact ? 0 : 2,
      signDisplay: options.signed ? 'exceptZero' : 'auto',
    }).format(safeAmount);
    return `${currency} ${n}`;
  }
}

export function currencySymbol(currency: string, locale: string): string {
  try {
    const parts = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      currencyDisplay: 'narrowSymbol',
    }).formatToParts(0);
    return parts.find((p) => p.type === 'currency')?.value ?? currency;
  } catch {
    return currency;
  }
}

export function formatNumber(value: number, locale: string, digits = 2): string {
  try {
    return new Intl.NumberFormat(locale, {
      minimumFractionDigits: 0,
      maximumFractionDigits: digits,
    }).format(value);
  } catch {
    return String(value);
  }
}

/** 90 -> "1h 30m", 45 -> "45m", 120 -> "2h". */
export function formatMinutes(totalMinutes: number): string {
  const rounded = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

/** Decimal hours -> "8.5h" without trailing zeros. */
export function formatHours(hours: number, locale = 'en-US'): string {
  return `${formatNumber(hours, locale, 2)}h`;
}

/** Convert decimal hours into "8h 30m". */
export function hoursToLabel(hours: number): string {
  return formatMinutes(Math.round(hours * 60));
}

export function formatClock(iso: string | null | undefined, pattern = 'h:mm a'): string {
  if (!iso) return '—';
  const date = parseISO(iso);
  if (!isValid(date)) return '—';
  return format(date, pattern);
}

export function formatDateKey(dateKey: string, pattern: string): string {
  const date = fromDateKey(dateKey);
  if (!isValid(date)) return dateKey;
  return format(date, pattern);
}

export function formatIsoDate(iso: string, pattern: string): string {
  const date = parseISO(iso);
  if (!isValid(date)) return iso;
  return format(date, pattern);
}

export function formatMonthKey(monthKey: string, pattern = 'MMMM yyyy'): string {
  const date = fromDateKey(`${monthKey}-01`);
  if (!isValid(date)) return monthKey;
  return format(date, pattern);
}

export function toDateInputValue(date: Date): string {
  return format(date, 'yyyy-MM-dd');
}

export function toTimeInputValue(date: Date): string {
  return format(date, 'HH:mm');
}

/** Apply a rounding rule to a money amount (2 decimal places). */
export function applyRounding(value: number, rule: RoundingRule): number {
  if (!Number.isFinite(value)) return 0;
  const factor = 100;
  const scaled = Number((Math.abs(value) * factor).toPrecision(12));
  let rounded: number;
  switch (rule) {
    case 'up':
      rounded = Math.ceil(scaled) / factor;
      break;
    case 'down':
      rounded = Math.floor(scaled) / factor;
      break;
    case 'nearest':
    case 'none':
    default:
      rounded = Math.round(scaled) / factor;
      break;
  }
  const signed = (value < 0 ? -1 : 1) * rounded;
  // Avoid negative zero leaking into UI or JSON.
  return Object.is(signed, -0) ? 0 : signed;
}

export function roundMoney(value: number, rule: RoundingRule = 'nearest'): number {
  return applyRounding(value, rule);
}
