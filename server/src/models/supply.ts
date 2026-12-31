import { ACTIVE, UNITS } from '../constants/enums';
import { addDays } from '../utils/helpers';
import { computeTotals, lineItem, money, oneOf, ref, reqText, requireItems, tenantModel, text, totals } from './base';

export const Material = tenantModel('Material', {
  name: reqText(), category: oneOf(['cement', 'steel', 'aggregates', 'bricks_blocks', 'electrical', 'plumbing', 'finishes', 'timber', 'consumables', 'other'], 'other'),
  unit: oneOf(UNITS, 'nos', { required: true }), standardRate: money(), reorderLevel: { type: Number, min: 0, default: 0 }, reorderQty: { type: Number, min: 0, default: 0 },
  leadTimeDays: { type: Number, min: 0, max: 365, default: 7 }, preferredSupplier: ref('Supplier'), hsnCode: text({ maxlength: 20 }), specification: text(),
  status: oneOf(ACTIVE, 'active'),
}, { sorts: [{ name: 1 }] });

/** Current balance per material and site. Written only by the inventory service. */
export const StockItem = tenantModel('StockItem', {
  material: ref('Material', { required: true }), site: ref('Site', { required: true }), project: ref('Project'),
  quantity: { type: Number, default: 0, min: 0 }, avgRate: money(), value: money(),
}, { unique: [['material', 'site']] });

/** Append-only stock ledger. */
export const StockMovement = tenantModel('StockMovement', {
  type: oneOf(['receipt', 'consumption', 'transfer', 'return', 'adjustment'], 'consumption', { required: true }),
  material: ref('Material', { required: true }), site: ref('Site', { required: true }), toSite: ref('Site'), project: ref('Project'),
  quantity: { type: Number, required: true, validate: { validator: (v: number) => v !== 0, message: 'Quantity cannot be zero' } },
  rate: money(), value: { type: Number, default: 0 }, balanceAfter: Number, date: { type: Date, default: Date.now }, purchaseOrder: ref('PurchaseOrder'),
  reference: text({ maxlength: 120 }), notes: text({ maxlength: 1000 }),
}, { sorts: [{ date: -1 }], indexes: [{ material: 1, date: -1 }, { site: 1, date: -1 }] });

export const PurchaseOrder = tenantModel('PurchaseOrder', {
  supplier: ref('Supplier', { required: true }), project: ref('Project', { required: true }), site: ref('Site', { required: true }), quotation: ref('Quotation'),
  orderDate: { type: Date, default: Date.now }, expectedDate: { type: Date, required: true }, receivedDate: Date,
  items: requireItems(lineItem({ material: ref('Material', { required: true }), receivedQty: { type: Number, default: 0, min: 0 } })), ...totals,
  status: { type: String, enum: ['draft', 'pending_approval', 'approved', 'rejected', 'ordered', 'partially_received', 'received', 'cancelled'], default: 'draft' },
  notes: text(),
}, { indexes: [{ supplier: 1 }, { isDeleted: 1, status: 1, project: 1, total: 1 }], setup: (s) => s.pre('validate', function () { computeTotals(this); }) });

export const Equipment = tenantModel('Equipment', {
  name: reqText(), category: oneOf(['earthmoving', 'lifting', 'concreting', 'transport', 'power', 'scaffolding', 'tools', 'other'], 'other'),
  make: text({ maxlength: 100 }), modelNumber: text({ maxlength: 100 }), serialNumber: text({ maxlength: 100 }),
  ownership: oneOf(['owned', 'rented', 'leased'], 'owned'), status: oneOf(['available', 'in_use', 'maintenance', 'retired'], 'available'),
  project: ref('Project'), site: ref('Site'), purchaseDate: Date, purchaseCost: money(), hourlyRate: money(), meterHours: { type: Number, min: 0, default: 0 },
  serviceIntervalDays: { type: Number, min: 1, max: 3650, default: 90 }, lastServiceDate: Date, nextServiceDate: Date, notes: text(),
}, {
  sorts: [{ name: 1 }], indexes: [{ nextServiceDate: 1 }],
  setup: (s) => s.pre('validate', function (this: any) {
    const from = this.lastServiceDate ?? this.purchaseDate;
    if (from && (this.isModified('lastServiceDate') || this.isModified('serviceIntervalDays') || !this.nextServiceDate)) this.nextServiceDate = addDays(from, this.serviceIntervalDays);
  }),
});

export const Maintenance = tenantModel('Maintenance', {
  title: reqText(), equipment: ref('Equipment', { required: true }), project: ref('Project'),
  type: oneOf(['preventive', 'breakdown', 'inspection'], 'preventive'), scheduledDate: { type: Date, required: true }, completedDate: Date,
  cost: money(), downtimeHours: { type: Number, min: 0, default: 0 }, meterReading: { type: Number, min: 0 }, vendor: text({ maxlength: 200 }), description: text(),
  status: { type: String, enum: ['scheduled', 'in_progress', 'completed', 'cancelled'], default: 'scheduled' },
}, { sorts: [{ scheduledDate: -1 }], indexes: [{ equipment: 1 }] });
