import type { MoneyCategory, MoneyLine, SalaryResult } from '../../domain/salary/types';
import type { LeaveType } from '../../domain/types';
import { downloadBlob, downloadText, timestampForFilename } from '../../lib/download';
import {
  formatDateKey,
  formatIsoDate,
  formatMinutes,
  formatMonthKey,
  formatNumber,
} from '../../lib/format';
import { t, type TranslationKey } from '../../lib/i18n';

export const CATEGORY_KEYS: Record<MoneyCategory, TranslationKey> = {
  absence: 'salary.kind.absence',
  late: 'salary.kind.late',
  earlyLeave: 'salary.kind.earlyLeave',
  halfDay: 'salary.kind.halfDay',
  unpaidLeave: 'salary.kind.unpaidLeave',
  deducted: 'salary.kind.deducted',
  overtime: 'salary.kind.overtime',
  allowance: 'salary.kind.allowance',
  adjustment: 'salary.kind.adjustment',
  other: 'salary.kind.other',
};

const LEAVE_LABEL_KEYS: Record<LeaveType, TranslationKey> = {
  annual: 'calendar.leave.annual',
  sick: 'calendar.leave.sick',
  paid: 'calendar.leave.paid',
  unpaid: 'calendar.leave.unpaid',
};

const LEAVE_ORDER: LeaveType[] = ['annual', 'sick', 'paid', 'unpaid'];

/* --------------------------------- CSV ----------------------------------- */

function csvCell(value: string | number): string {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function csvRow(cells: Array<string | number>): string {
  return cells.map(csvCell).join(',');
}

function fixed(value: number): string {
  return value.toFixed(2);
}

/** Full monthly salary report as CSV (without a BOM). */
export function buildSalaryCsv(result: SalaryResult): string {
  const lines: string[] = [];

  lines.push(csvRow([`${t('app.name')} - ${t('salary.title')}`, formatMonthKey(result.month)]));
  lines.push(csvRow([t('salary.baseSalary'), fixed(result.baseSalary)]));
  lines.push(csvRow([t('salary.dailyRate'), fixed(result.dailyRate)]));
  lines.push(csvRow([t('salary.workingDays'), result.workingDaysInMonth]));
  lines.push(csvRow([t('salary.deductions'), fixed(result.totalDeductions)]));
  lines.push(csvRow([t('salary.additions'), fixed(result.totalAdditions)]));
  lines.push(csvRow([t('salary.netSalary'), fixed(result.net)]));

  lines.push('');
  lines.push(csvRow([t('salary.breakdown')]));
  lines.push(
    csvRow([
      t('export.type'),
      t('export.category'),
      t('export.label'),
      t('common.reason'),
      t('common.date'),
      t('common.amount'),
    ]),
  );
  const allLines: MoneyLine[] = [...result.deductions, ...result.additions];
  if (allLines.length === 0) {
    lines.push(csvRow([t('salary.noItems')]));
  } else {
    for (const line of allLines) {
      lines.push(
        csvRow([
          line.kind === 'deduction' ? t('export.deduction') : t('export.addition'),
          t(CATEGORY_KEYS[line.category]),
          line.label,
          line.reason,
          line.date ?? '',
          `${line.kind === 'deduction' ? '-' : ''}${fixed(line.amount)}`,
        ]),
      );
    }
  }

  lines.push('');
  lines.push(csvRow([t('salary.modeSplit')]));
  lines.push(
    csvRow([
      t('common.mode'),
      t('salary.days'),
      t('export.dayEquivalents'),
      t('salary.hours'),
      t('salary.earned'),
      t('salary.deducted'),
    ]),
  );
  for (const split of [result.modeSplit.remote, result.modeSplit.onsite]) {
    lines.push(
      csvRow([
        split.mode === 'remote' ? t('salary.remote') : t('salary.onsite'),
        split.attendedDays,
        split.dayEquivalents,
        (split.workedMinutes / 60).toFixed(2),
        fixed(split.earned),
        fixed(split.deducted),
      ]),
    );
  }

  lines.push('');
  lines.push(csvRow([t('salary.leavesTaken')]));
  lines.push(csvRow([t('export.leaveType'), t('salary.days'), t('export.paid')]));
  for (const type of LEAVE_ORDER) {
    const entry = result.leaveSummary[type];
    lines.push(
      csvRow([
        t(LEAVE_LABEL_KEYS[type]),
        entry.days,
        entry.paid ? t('common.yes') : t('common.no'),
      ]),
    );
  }

  return lines.join('\r\n');
}

export function downloadSalaryCsv(result: SalaryResult): void {
  downloadText(`clockwise-salary-${result.month}.csv`, `\uFEFF${buildSalaryCsv(result)}\r\n`, 'text/csv');
}

/* --------------------------------- PDF ----------------------------------- */

export interface SalaryPdfInput {
  result: SalaryResult;
  locale: string;
  dateFormat: string;
}

/**
 * Render a one-to-few page salary statement with jsPDF (loaded on demand).
 * Amounts use the ISO currency code + plain number so every glyph is
 * available in the built-in Helvetica font.
 */
export async function downloadSalaryPdf({ result, locale, dateFormat }: SalaryPdfInput): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 40;
  const contentWidth = pageWidth - margin * 2;
  const bottomLimit = pageHeight - margin;
  let y = margin;

  const money = (value: number) => `${result.currency} ${formatNumber(value, locale, 2)}`;
  const ensure = (height: number) => {
    if (y + height > bottomLimit) {
      doc.addPage();
      y = margin;
    }
  };

  const drawSectionTitle = (label: string) => {
    ensure(30);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(30, 30, 30);
    doc.text(label, margin, y);
    y += 17;
  };

  const drawSummaryRow = (label: string, value: string) => {
    ensure(20);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(30, 30, 30);
    doc.text(label, margin, y);
    doc.text(value, pageWidth - margin, y, { align: 'right' });
    y += 16;
  };

  const drawLines = (title: string, lines: MoneyLine[], emptyText: string) => {
    drawSectionTitle(title);
    if (lines.length === 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      doc.setTextColor(120, 120, 120);
      doc.text(emptyText, margin, y);
      y += 18;
      doc.setTextColor(30, 30, 30);
      return;
    }
    for (const line of lines) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      const labelLines = doc.splitTextToSize(line.label, contentWidth - 105) as string[];
      const metaText = `${line.date ? `${formatDateKey(line.date, 'MMM d')} - ` : ''}${line.reason}`;
      const metaLines = doc.splitTextToSize(metaText, contentWidth - 10) as string[];
      const blockHeight = labelLines.length * 13 + metaLines.length * 11 + 8;
      ensure(blockHeight);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      doc.setTextColor(30, 30, 30);
      doc.text(labelLines, margin, y);
      doc.text(
        `${line.kind === 'deduction' ? '- ' : '+ '}${money(line.amount)}`,
        pageWidth - margin,
        y,
        { align: 'right' },
      );
      y += labelLines.length * 13;

      doc.setFontSize(8.5);
      doc.setTextColor(110, 110, 110);
      doc.text(metaLines, margin, y);
      y += metaLines.length * 11 + 7;
      doc.setTextColor(30, 30, 30);
    }
  };

  // Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(19);
  doc.setTextColor(20, 20, 20);
  doc.text(`${t('app.name')} - ${t('salary.title')}`, margin, y + 14);
  y += 26;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(110, 110, 110);
  doc.text(`${formatMonthKey(result.month)}  -  ${t('app.tagline')}`, margin, y + 10);
  y += 28;

  // Summary
  drawSummaryRow(t('salary.baseSalary'), money(result.baseSalary));
  drawSummaryRow(t('salary.dailyRate'), money(result.dailyRate));
  drawSummaryRow(t('salary.workingDays'), String(result.workingDaysInMonth));
  drawSummaryRow(
    t('salary.deductions'),
    result.totalDeductions > 0 ? `- ${money(result.totalDeductions)}` : money(0),
  );
  drawSummaryRow(
    t('salary.additions'),
    result.totalAdditions > 0 ? `+ ${money(result.totalAdditions)}` : money(0),
  );

  ensure(46);
  doc.setDrawColor(205, 205, 210);
  doc.setLineWidth(0.7);
  doc.line(margin, y - 4, pageWidth - margin, y - 4);
  y += 15;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(20, 20, 20);
  doc.text(t('salary.netSalary'), margin, y);
  doc.text(money(result.net), pageWidth - margin, y, { align: 'right' });
  y += 28;

  // Itemized breakdown
  drawLines(t('salary.deductions'), result.deductions, t('salary.noDeductions'));
  y += 6;
  drawLines(t('salary.additions'), result.additions, t('salary.noAdditions'));
  y += 8;

  // Remote vs onsite
  drawSectionTitle(t('salary.modeSplit'));
  for (const split of [result.modeSplit.remote, result.modeSplit.onsite]) {
    ensure(40);
    const modeLabel = split.mode === 'remote' ? t('salary.remote') : t('salary.onsite');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(30, 30, 30);
    doc.text(modeLabel, margin, y);
    doc.setFont('helvetica', 'normal');
    doc.text(
      `${split.attendedDays} ${t('salary.days').toLowerCase()}  -  ${formatMinutes(split.workedMinutes)}  -  ${formatMinutes(split.overtimeMinutes)} ${t('calendar.overtime').toLowerCase()}`,
      margin + 85,
      y,
    );
    y += 13;
    doc.setFontSize(9);
    doc.setTextColor(95, 95, 105);
    doc.text(
      `${t('export.earned')}: ${money(split.earned)}    ${t('export.deducted')}: ${money(split.deducted)}`,
      margin + 85,
      y,
    );
    y += 19;
    doc.setTextColor(30, 30, 30);
  }
  y += 6;

  // Leave summary
  drawSectionTitle(t('salary.leavesTaken'));
  for (const type of LEAVE_ORDER) {
    const entry = result.leaveSummary[type];
    ensure(16);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(30, 30, 30);
    doc.text(t(LEAVE_LABEL_KEYS[type]), margin, y);
    doc.text(
      `${entry.days} ${t('common.days')}  (${entry.paid ? t('export.paid') : t('export.unpaid')})`,
      pageWidth - margin,
      y,
      { align: 'right' },
    );
    y += 15;
  }

  // Footer note
  ensure(30);
  y += 10;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(140, 140, 140);
  doc.text(
    `${t('export.generated')} - ${formatIsoDate(new Date().toISOString(), dateFormat)}`,
    margin,
    y,
  );

  const blob = doc.output('blob');
  downloadBlob(`clockwise-salary-${result.month}-${timestampForFilename()}.pdf`, blob);
}
