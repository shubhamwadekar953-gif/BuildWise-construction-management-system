import { Model, Schema, model } from 'mongoose';
import { round2 } from '../utils/helpers';

export type AnyModel = Model<any, any, any, any, any, any>;
export type AnySchema = Schema<any, any, any, any, any, any, any, any, any, any, any>;
export type Fields = Record<string, any>;

/** Schemas are described as data, so Mongoose's deep type inference is bypassed on purpose (it is slow and adds nothing here). */
const SchemaCtor = Schema as unknown as new (def: Fields, opts?: Fields) => AnySchema;
export const schemaOf = (def: Fields, opts?: Fields): AnySchema => new SchemaCtor(def, opts);
export const defineModel = (name: string, schema: AnySchema): AnyModel => (model as any)(name, schema);

export const ref = (name: string, extra: object = {}) => ({ type: Schema.Types.ObjectId, ref: name, ...extra });
export const oneOf = (values: string[], def?: string, extra: object = {}) => ({ type: String, enum: values, default: def, ...extra });
export const text = (extra: object = {}) => ({ type: String, trim: true, maxlength: 5000, ...extra });
export const reqText = (max = 200) => ({ type: String, trim: true, required: true, maxlength: max });
export const money = (extra: object = {}) => ({ type: Number, min: 0, max: 1e13, default: 0, ...extra });
export const percent = (def = 0) => ({ type: Number, min: 0, max: 100, default: def });
export const email = (extra: object = {}) => ({
  type: String, trim: true, lowercase: true, maxlength: 200,
  match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Enter a valid e-mail address'], ...extra,
});
export const phone = () => ({ type: String, trim: true, match: [/^[+()\d\s-]{7,20}$/, 'Enter a valid phone number'] });
export const latitude = { type: Number, min: -90, max: 90 };
export const longitude = { type: Number, min: -180, max: 180 };
export const address = { address: text({ maxlength: 500 }), city: text({ maxlength: 100 }), state: text({ maxlength: 100 }), postalCode: text({ maxlength: 20 }) };

export const lineItem = (extra: Fields = {}) =>
  schemaOf({
    material: ref('Material'),
    description: text({ maxlength: 500 }),
    quantity: { type: Number, required: true, min: [0.001, 'Quantity must be greater than zero'], max: 1e9 },
    unit: text({ maxlength: 20 }),
    rate: { ...money(), required: true },
    taxRate: percent(0),
    amount: money(),
    ...extra,
  });

/** Totals are always derived on the server; values sent by a client are overwritten. */
export function computeTotals(doc: any): void {
  let subtotal = 0;
  let tax = 0;
  for (const i of doc.items ?? []) {
    i.amount = round2((i.quantity || 0) * (i.rate || 0));
    subtotal += i.amount;
    tax += round2((i.amount * (i.taxRate || 0)) / 100);
  }
  doc.subtotal = round2(subtotal);
  doc.taxTotal = round2(tax);
  doc.total = round2(subtotal + tax);
}
export const totals = { subtotal: money(), taxTotal: money(), total: money() };

export const requireItems = (type: AnySchema) => ({
  type: [type],
  validate: { validator: (v: unknown[]) => v.length > 0, message: 'Add at least one line item' },
});

export function dateOrder(schema: AnySchema, start: string, end: string, message: string): void {
  schema.pre('validate', function (this: any) {
    if (this[start] && this[end] && this[end] < this[start]) this.invalidate(end, message);
  });
}

interface Options {
  indexes?: Record<string, 1 | -1>[];
  /** Default order of the list, when it is not the creation date. */
  sorts?: Record<string, 1 | -1>[];
  /** Unique among non-deleted records of the same company. */
  unique?: string[][];
  setup?: (schema: AnySchema) => void;
}

/** Declares a tenant-owned model with auditing fields, soft delete and a readable code. */
export function tenantModel(name: string, fields: Fields, opts: Options = {}): AnyModel {
  const schema = schemaOf(
    {
      company: ref('Company', { required: true }),
      code: { type: String },
      ...fields,
      createdBy: ref('User'),
      updatedBy: ref('User'),
      isDeleted: { type: Boolean, default: false },
      deletedAt: Date,
      workflowLog: [{ _id: false, action: String, from: String, to: String, by: ref('User'), byName: String, at: Date, note: String }],
    },
    { timestamps: true, optimisticConcurrency: true, minimize: false },
  );
  // Lists sort by date and then by _id. An index that ends the same way hands over one page without reading every record.
  schema.index({ company: 1, isDeleted: 1, createdAt: -1, _id: -1 });
  schema.index({ company: 1, code: 1 }, { unique: true, partialFilterExpression: { code: { $type: 'string' } } });
  if (fields['project']) schema.index({ company: 1, isDeleted: 1, project: 1, createdAt: -1, _id: -1 });
  if (fields['status']) schema.index({ company: 1, isDeleted: 1, status: 1, createdAt: -1, _id: -1 });
  for (const s of opts.sorts ?? []) schema.index({ company: 1, isDeleted: 1, ...s, _id: -1 });
  for (const i of opts.indexes ?? []) schema.index({ company: 1, ...i });
  for (const u of opts.unique ?? []) {
    schema.index(Object.fromEntries([['company', 1], ...u.map((k) => [k, 1])]) as any, {
      unique: true,
      partialFilterExpression: { isDeleted: false, ...Object.fromEntries(u.map((k) => [k, { $exists: true }])) },
    });
  }
  opts.setup?.(schema);
  return defineModel(name, schema);
}
