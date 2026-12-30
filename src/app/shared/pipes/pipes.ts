import { Pipe, PipeTransform } from '@angular/core';
import { AuthService } from '../../core/services/auth.service';

const ACRONYMS: Record<string, string> = { upi: 'UPI', hvac: 'HVAC', na: 'N/A', qc: 'QC', ppe_violation: 'PPE violation', hr: 'HR', todo: 'To do' };
export function humanize(v: unknown): string {
  if (v === null || v === undefined) return '';
  const s = String(v);
  if (/^[A-Z]{2,4}$/.test(s)) return s;
  return ACRONYMS[s] ?? s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
}
export function refLabel(v: any): string {
  if (!v) return '';
  if (Array.isArray(v)) return v.map(refLabel).filter(Boolean).join(', ');
  return typeof v === 'object' ? v.name ?? v.title ?? v.code ?? '' : '';
}
export function formatMoney(v: unknown, currency: string, compact = false): string {
  const n = Number(v ?? 0);
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  // Browsers abbreviate Indian amounts as T/L/Cr; "K" reads better than "T" for thousands.
  if (compact && Math.abs(n) < 100_000) return new Intl.NumberFormat(locale, { style: 'currency', currency, maximumFractionDigits: 0 }).format(n);
  return new Intl.NumberFormat(locale, compact ? { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 1 } : { style: 'currency', currency, minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 }).format(n);
}
/** Calendar dates are stored as UTC midnight and must not shift with the viewer's time zone. */
export function formatDate(v: unknown, withTime = false): string {
  if (!v) return '';
  const d = new Date(v as string);
  if (Number.isNaN(d.getTime())) return '';
  return withTime ? d.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

@Pipe({ name: 'humanize' }) export class HumanizePipe implements PipeTransform { transform = humanize; }
@Pipe({ name: 'refLabel' }) export class RefLabelPipe implements PipeTransform { transform = refLabel; }
@Pipe({ name: 'day' }) export class DayPipe implements PipeTransform { transform(v: unknown, withTime = false): string { return formatDate(v, withTime); } }
@Pipe({ name: 'money' }) export class MoneyPipe implements PipeTransform {
  constructor(private auth: AuthService) {}
  transform(v: unknown, compact = false): string { return formatMoney(v, this.auth.currency, compact); }
}
@Pipe({ name: 'fileSize' }) export class FileSizePipe implements PipeTransform {
  transform(b: number | undefined): string { return !b ? '' : b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`; }
}
@Pipe({ name: 'ago' }) export class AgoPipe implements PipeTransform {
  transform(v: string | undefined): string {
    if (!v) return '';
    const s = (Date.now() - new Date(v).getTime()) / 1000;
    if (s < 60) return 'just now';
    if (s < 3600) return `${Math.floor(s / 60)} min ago`;
    if (s < 86_400) return `${Math.floor(s / 3600)} h ago`;
    return s < 604_800 ? `${Math.floor(s / 86_400)} d ago` : new Date(v).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  }
}
