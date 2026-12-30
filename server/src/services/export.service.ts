import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import type { Response } from 'express';
import type { Actor } from '../interfaces';
import type { ResourceDefinition } from '../interfaces/resource';
import { Company } from '../models';
import { badRequest, notFound } from '../utils/errors';
import { humanize } from '../utils/helpers';
import type { Report, ReportColumn } from './analytics.service';
import { audit } from './audit.service';
import { get, list } from './resource.service';

const EXPORT_LIMIT = 5000;
const iso = (v: unknown) => (v ? new Date(v as string).toISOString().slice(0, 10) : '');
const amount = (v: unknown) => Number(v ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const display = (v: any): string => {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return iso(v);
  if (Array.isArray(v)) return v.map(display).join(', ');
  if (typeof v === 'object') return String(v.name ?? v.title ?? v.code ?? '');
  return typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(v);
};
const cell = (v: unknown, type: ReportColumn['type']): string =>
  v === null || v === undefined ? '-' : type === 'money' ? amount(v) : type === 'date' ? iso(v) : type === 'percent' ? `${v}%` : /^[a-z]+(_[a-z]+)*$/.test(String(v)) ? humanize(String(v)) : display(v);

export type Format = 'xlsx' | 'pdf';
export const parseFormat = (v: unknown): Format => {
  if (v !== 'xlsx' && v !== 'pdf') throw badRequest('Format must be xlsx or pdf');
  return v;
};
const headers = (res: Response, name: string, format: Format) => {
  res.setHeader('Content-Type', format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${iso(new Date())}.${format}"`);
};

export async function sendReport(res: Response, actor: Actor, report: Omit<Report, 'key'>, format: Format): Promise<void> {
  const company: any = await Company.findById(actor.companyId).select('name currency').lean();
  await audit(actor, 'export', 'reports', { label: report.title }, { note: `${format}, ${report.rows.length} rows` });
  headers(res, report.title, format);
  if (format === 'xlsx') await xlsx(res, report, company);
  else tablePdf(res, report, company);
}

async function xlsx(res: Response, r: Omit<Report, 'key'>, company: any): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = company.name;
  const ws = wb.addWorksheet(r.title.replace(/[*?:\\/[\]]/g, ' ').slice(0, 31), { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = r.columns.map((c) => ({ key: c.key, header: c.type === 'money' ? `${c.label} (${company.currency})` : c.label, width: Math.max(12, c.label.length + 6, c.type === 'text' ? 22 : 0) }));
  for (const row of r.rows) ws.addRow(r.columns.map((c) => { const v = row[c.key]; return v === null || v === undefined ? null : c.type === 'date' ? new Date(v as string) : c.type && c.type !== 'text' ? Number(v) : display(v); }));
  r.columns.forEach((c, i) => { if (c.type === 'money') ws.getColumn(i + 1).numFmt = '#,##0.00'; if (c.type === 'date') ws.getColumn(i + 1).numFmt = 'yyyy-mm-dd'; });
  ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1B4F82' } };
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: r.columns.length } };
  await wb.xlsx.write(res);
  res.end();
}

const INK = '#1b2733';
const MUTED = '#5b6875';
const LINE = '#d5dbe1';

function drawTable(doc: PDFKit.PDFDocument, columns: ReportColumn[], rows: Record<string, unknown>[]): void {
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  const weights = columns.map((c) => (!c.type || c.type === 'text' ? 2 : 1.25));
  const unit = width / weights.reduce((a, b) => a + b, 0);
  const right = (c: ReportColumn) => (['money', 'number', 'percent'].includes(c.type ?? '') ? 'right' : 'left') as 'left' | 'right';
  const row = (values: string[], head: boolean) => {
    doc.font(head ? 'Helvetica-Bold' : 'Helvetica').fontSize(8).fillColor(head ? MUTED : INK);
    const h = Math.max(...values.map((v, i) => doc.heightOfString(v, { width: weights[i]! * unit - 8 }))) + 8;
    if (doc.y + h > doc.page.height - doc.page.margins.bottom) { doc.addPage(); if (!head) { row(columns.map((c) => c.label), true); doc.font('Helvetica').fillColor(INK); } }
    const y = doc.y;
    let x = left;
    values.forEach((v, i) => { doc.text(v, x + 4, y + 4, { width: weights[i]! * unit - 8, align: right(columns[i]!) }); x += weights[i]! * unit; });
    doc.moveTo(left, y + h).lineTo(left + width, y + h).lineWidth(0.5).strokeColor(LINE).stroke();
    doc.y = y + h;
  };
  row(columns.map((c) => c.label), true);
  for (const r of rows) row(columns.map((c) => cell(r[c.key], c.type)), false);
  doc.x = left;
}

function tablePdf(res: Response, r: Omit<Report, 'key'>, company: any): void {
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 36 });
  doc.pipe(res);
  doc.font('Helvetica-Bold').fontSize(16).fillColor(INK).text(r.title);
  doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(`${company.name}  |  ${iso(new Date())}  |  ${r.rows.length} rows  |  Amounts in ${company.currency}`).moveDown(1);
  drawTable(doc, r.columns, r.rows);
  doc.end();
}

/* ---------- resource exports ---------- */

const SKIP = new Set(['_id', '__v', 'company', 'isDeleted', 'deletedAt', 'updatedBy', 'updatedAt', 'latitude', 'longitude', 'file', 'team', 'attendees']);
function exportColumns(def: ResourceDefinition): ReportColumn[] {
  const moneyish = new Set(['amount', 'total', 'subtotal', 'taxTotal', 'taxAmount', 'balance', 'paidAmount', 'contractValue', 'estimatedCost', 'standardRate', 'rate', 'avgRate', 'value', 'wage', 'dailyWage', 'salary', 'cost', 'purchaseCost', 'hourlyRate', 'plannedCost', 'estimatedValue', 'securityDeposit']);
  return Object.entries<any>(def.model.schema.paths)
    .filter(([p, t]) => !p.includes('.') && !SKIP.has(p) && !def.secretFields?.includes(p) && !t.schema && t.instance !== 'Array' && t.instance !== 'Mixed')
    .map(([key, t]) => ({ key, label: humanize(key), type: moneyish.has(key) ? 'money' : t.instance === 'Number' ? 'number' : t.instance === 'Date' ? 'date' : 'text' }) as ReportColumn);
}

export async function exportList(res: Response, def: ResourceDefinition, actor: Actor, query: Record<string, unknown>): Promise<void> {
  const format = parseFormat(query['format']);
  const { items, total } = await list(def, actor, { ...query, format: undefined, page: 1, pageSize: EXPORT_LIMIT }, EXPORT_LIMIT);
  // A file that silently misses rows is worse than no file.
  if (total > EXPORT_LIMIT) throw badRequest(`This list has ${total.toLocaleString('en-IN')} records. Use the filters to get to ${EXPORT_LIMIT.toLocaleString('en-IN')} or fewer, then export again.`);
  // Drops protected and unused columns; a landscape page fits about ten.
  const used = exportColumns(def).filter((c) => items.some((i: any) => i[c.key] !== undefined && i[c.key] !== null && i[c.key] !== ''));
  await sendReport(res, actor, { title: `${def.label} list`, columns: format === 'pdf' ? used.slice(0, 10) : used, rows: items }, format);
}

/** Printable commercial document: invoice, purchase order, work order or quotation. */
export async function documentPdf(res: Response, def: ResourceDefinition, actor: Actor, id: string): Promise<void> {
  if (!['invoices', 'purchases', 'work-orders', 'quotations'].includes(def.key)) throw notFound('This record has no printable document');
  const r = await get(def, actor, id);
  const company: any = await Company.findById(actor.companyId).lean();
  headers(res, `${r.code}`, 'pdf');
  const doc = new PDFDocument({ size: 'A4', margin: 48 });
  doc.pipe(res);
  const party = r.client ?? r.supplier ?? r.contractor;
  doc.font('Helvetica-Bold').fontSize(18).fillColor(INK).text(company.legalName || company.name);
  doc.font('Helvetica').fontSize(9).fillColor(MUTED).text([company.address, company.city, company.state, company.postalCode].filter(Boolean).join(', ') || ' ');
  doc.text([company.taxId && `Tax ID ${company.taxId}`, company.email, company.phone].filter(Boolean).join('  |  ') || ' ').moveDown(1.5);
  doc.font('Helvetica-Bold').fontSize(14).fillColor(INK).text(`${def.label}  ${r.code}`).moveDown(0.4);
  const facts: [string, string][] = [
    [r.client ? 'Billed to' : 'Vendor', party?.name ?? '-'], ['Project', r.project?.name ?? '-'], ['Status', humanize(r.status)],
    ...([['Issue date', r.issueDate], ['Due date', r.dueDate], ['Order date', r.orderDate], ['Expected', r.expectedDate], ['Start', r.startDate], ['End', r.endDate], ['Valid until', r.validUntil]] as [string, unknown][]).filter(([, v]) => v).map(([k, v]) => [k, iso(v)] as [string, string]),
  ];
  for (const [k, v] of facts) { const y = doc.y; doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(k, 48, y, { width: 90 }); doc.fillColor(INK).text(v, 140, y, { width: 360 }); }
  doc.x = 48;
  doc.moveDown(1.2);
  drawTable(doc, [{ key: 'description', label: 'Description' }, { key: 'quantity', label: 'Qty', type: 'number' }, { key: 'unit', label: 'Unit' }, { key: 'rate', label: 'Rate', type: 'money' }, { key: 'taxRate', label: 'Tax', type: 'percent' }, { key: 'amount', label: 'Amount', type: 'money' }],
    r.items.map((i: any) => ({ ...i, description: i.description || i.material?.name })));
  doc.moveDown(0.8);
  const sums: [string, unknown][] = [['Subtotal', r.subtotal], ['Tax', r.taxTotal], ['Total', r.total], ...(def.key === 'invoices' ? ([['Paid', r.paidAmount], ['Balance due', r.balance]] as [string, unknown][]) : [])];
  for (const [k, v] of sums) { const y = doc.y; const bold = k === 'Total' || k === 'Balance due'; doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(10).fillColor(INK).text(k, 320, y, { width: 90 }); doc.text(`${company.currency} ${amount(v)}`, 410, y, { width: 137, align: 'right' }); }
  if (r.notes) { doc.moveDown(1.5); doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(r.notes, 48); }
  doc.end();
}
