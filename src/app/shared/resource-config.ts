import { InjectionToken, Type } from '@angular/core';
import { Observable } from 'rxjs';
import { Rec } from '../core/models';

export type FieldType = 'text' | 'textarea' | 'number' | 'money' | 'percent' | 'date' | 'datetime' | 'select' | 'ref' | 'multiref' | 'bool' | 'tags' | 'email' | 'phone' | 'password' | 'file' | 'lines';

export interface FieldDef {
  key: string;
  label: string;
  type?: FieldType;
  required?: boolean;
  options?: string[];
  /** Lookup resource for ref fields. */
  ref?: string;
  /** Limits the lookup by other form values: { apiFilter: formKey }. */
  refBy?: Record<string, string>;
  /** Fixed limits of the lookup, for example only open invoices. */
  refFilter?: Record<string, string>;
  hint?: string;
  placeholder?: string;
  wide?: boolean;
  default?: unknown | (() => unknown);
  min?: number;
  max?: number;
  step?: number;
  /** Columns of a repeating group. */
  columns?: FieldDef[];
  /** Adds amount and totals to the group. */
  priced?: boolean;
  showIf?: (value: Rec) => boolean;
  createOnly?: boolean;
  /** Hidden without this permission. */
  permission?: string;
}
export interface FieldSection { title: string; fields: FieldDef[]; }

export type ColumnType = 'text' | 'ref' | 'money' | 'number' | 'date' | 'datetime' | 'status' | 'progress' | 'enum' | 'bool' | 'rating';
export interface ColumnDef { key: string; label: string; type?: ColumnType; sub?: string; subType?: ColumnType; sortable?: boolean; sortKey?: string; permission?: string; }
export interface FilterDef { key: string; label: string; options?: string[]; ref?: string; }
export interface RelatedDef { title: string; resource: string; param: string; permission?: string; columns: ColumnDef[]; }

/** Card layout of a list. The table stays one click away. */
export interface CardsDef {
  /** project: photo card. photo: bundled picture by category. person: initials. sheet: preview of the stored file. */
  layout: 'project' | 'photo' | 'person' | 'sheet';
  /** Folder under assets/photos; the record's category picks the picture. */
  folder?: 'materials' | 'equipment';
  sub?: ColumnDef;
  facts: ColumnDef[];
}
/** Figures above a list, chosen for what people decide on that screen. */
export interface InsightDef {
  /** Workflow order; each step shows its count and value and filters the list. */
  pipeline?: string[];
  /** Share by an enum field; a row filters the list when the field is also a filter. */
  split?: { key: string; label: string; by?: 'count' | 'amount' };
  /** What has expired or falls due soon. */
  due?: { key: string; label: string; passed: string };
  /** Last six months. */
  trend?: { label: string; by: 'count' | 'amount' };
}

export interface ResourceConfig {
  /** API path segment. */
  key: string;
  permission?: string;
  title: string;
  singular: string;
  description?: string;
  icon: string;
  titleKey: string;
  columns: ColumnDef[];
  cards?: CardsDef;
  insight?: InsightDef;
  /** Key figures under the title of a record. */
  highlights?: ColumnDef[];
  filters?: FilterDef[];
  dateFilter?: string;
  searchHint?: string;
  sections: FieldSection[];
  /** Read-only values shown on the record page. */
  derived?: FieldDef[];
  related?: RelatedDef[];
  amountLabel?: string;
  views?: { label: string; link: string; icon: string }[];
  createLabel?: string;
  noCreate?: boolean;
  noEdit?: boolean;
  comments?: boolean;
  attachments?: boolean;
  versions?: boolean;
  pdf?: boolean;
  qr?: boolean;
  /** Feature components rendered on the record page. */
  extras?: Type<unknown>[];
  emptyHint?: string;
}

/** Gives feature components on a record page access to the record. */
export interface RecordContext { record$: Observable<Rec>; reload: () => void; }
export const RECORD_CONTEXT = new InjectionToken<RecordContext>('RECORD_CONTEXT');

/* Common building blocks */
export const PRIORITIES = ['low', 'medium', 'high', 'critical'];
export const UNITS = ['nos', 'bag', 'kg', 'tonne', 'cum', 'sqm', 'rm', 'litre', 'hour', 'day', 'lump_sum', 'set', 'box'];
export const COST_CATEGORIES = ['materials', 'labour', 'equipment', 'subcontract', 'permits', 'overheads', 'other'];
export const TRADES = ['general', 'civil', 'electrical', 'plumbing', 'hvac', 'carpentry', 'steel', 'painting', 'masonry', 'tiling', 'landscaping'];
export const PAYMENT_METHODS = ['bank_transfer', 'cheque', 'cash', 'upi', 'card'];
export const today = () => new Date().toLocaleDateString('en-CA');
export const inDays = (n: number) => () => new Date(Date.now() + n * 86_400_000).toLocaleDateString('en-CA');
export const projectField: FieldDef = { key: 'project', label: 'Project', type: 'ref', ref: 'projects', required: true };
export const siteField = (required = false): FieldDef => ({ key: 'site', label: 'Site', type: 'ref', ref: 'sites', refBy: { project: 'project' }, required });
export const addressFields: FieldDef[] = [
  { key: 'address', label: 'Address', wide: true }, { key: 'city', label: 'City' }, { key: 'state', label: 'State' }, { key: 'postalCode', label: 'Postal code' },
];
export const contactFields: FieldDef[] = [{ key: 'contactPerson', label: 'Contact person' }, { key: 'email', label: 'E-mail', type: 'email' }, { key: 'phone', label: 'Phone', type: 'phone' }];
export const pricedLines = (withMaterial = false): FieldDef => ({
  key: 'items', label: 'Line items', type: 'lines', required: true, wide: true, priced: true,
  columns: [
    ...(withMaterial ? [{ key: 'material', label: 'Material', type: 'ref', ref: 'materials', required: true } as FieldDef] : []),
    { key: 'description', label: 'Description', required: !withMaterial }, { key: 'quantity', label: 'Quantity', type: 'number', required: true, min: 0.001, default: 1 },
    { key: 'unit', label: 'Unit', type: 'select', options: UNITS, default: 'nos' }, { key: 'rate', label: 'Rate', type: 'money', required: true }, { key: 'taxRate', label: 'Tax %', type: 'percent', default: 18 },
  ],
});
export const codeColumn: ColumnDef = { key: 'code', label: 'Code', sortable: true };
export const statusColumn: ColumnDef = { key: 'status', label: 'Status', type: 'status', sortable: true };
export const projectColumn: ColumnDef = { key: 'project', label: 'Project', type: 'ref' };
export const projectFilter: FilterDef = { key: 'project', label: 'Project', ref: 'projects' };
export const contactColumns: ColumnDef[] = [{ key: 'contactPerson', label: 'Contact', sub: 'phone' }, { key: 'email', label: 'E-mail' }, { key: 'city', label: 'City', sortable: true }];
