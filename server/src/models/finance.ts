import { COST_CATEGORIES, PAYMENT_METHODS } from '../constants/enums';
import { round2 } from '../utils/helpers';
import { computeTotals, dateOrder, lineItem, money, oneOf, ref, reqText, requireItems, tenantModel, text, totals } from './base';

export const Expense = tenantModel('Expense', {
  title: reqText(), project: ref('Project', { required: true }), category: oneOf(COST_CATEGORIES, 'materials', { required: true }),
  date: { type: Date, required: true }, amount: { ...money(), required: true, min: [0.01, 'Amount must be greater than zero'] }, taxAmount: money(), total: money(),
  supplier: ref('Supplier'), paymentMethod: oneOf(PAYMENT_METHODS, 'bank_transfer'), reference: text({ maxlength: 120 }), notes: text(),
  status: { type: String, enum: ['draft', 'pending_approval', 'approved', 'rejected'], default: 'draft' },
}, { sorts: [{ date: -1 }], indexes: [{ isDeleted: 1, status: 1, project: 1, category: 1, total: 1 }, { isDeleted: 1, status: 1, date: 1, total: 1 }], setup: (s) => s.pre('validate', function (this: any) { this.total = round2((this.amount || 0) + (this.taxAmount || 0)); }) });

export const Invoice = tenantModel('Invoice', {
  type: oneOf(['receivable', 'payable'], 'receivable', { required: true }),
  client: ref('Client', { required: [function (this: any) { return this.type === 'receivable'; }, 'Select the client being billed'] }),
  supplier: ref('Supplier'), contractor: ref('Contractor'), project: ref('Project', { required: true }), purchaseOrder: ref('PurchaseOrder'), workOrder: ref('WorkOrder'),
  vendorInvoiceNo: text({ maxlength: 80 }), category: oneOf(COST_CATEGORIES, 'materials'),
  issueDate: { type: Date, required: true }, dueDate: { type: Date, required: true }, items: requireItems(lineItem()), ...totals,
  paidAmount: money(), balance: money(), notes: text(),
  status: { type: String, enum: ['draft', 'issued', 'partially_paid', 'paid', 'cancelled'], default: 'draft' },
}, {
  sorts: [{ issueDate: -1 }],
  // The last one holds everything the cost calculation adds up.
  indexes: [{ type: 1, dueDate: 1 }, { client: 1 }, { isDeleted: 1, type: 1, status: 1, project: 1, category: 1, total: 1, purchaseOrder: 1, workOrder: 1 }],
  setup: (s) => {
    dateOrder(s, 'issueDate', 'dueDate', 'Due date must be on or after the issue date');
    s.pre('validate', function (this: any) {
      computeTotals(this);
      this.balance = round2(this.total - (this.paidAmount || 0));
      if (this.type === 'receivable') { this.supplier = undefined; this.contractor = undefined; }
      else { this.client = undefined; if (!this.supplier && !this.contractor) this.invalidate('supplier', 'Select a supplier or a contractor'); }
    });
  },
});

export const Payment = tenantModel('Payment', {
  invoice: ref('Invoice', { required: true }), direction: oneOf(['received', 'paid'], 'received'), project: ref('Project'), client: ref('Client'), supplier: ref('Supplier'), contractor: ref('Contractor'),
  amount: { ...money(), required: true, min: [0.01, 'Amount must be greater than zero'] }, date: { type: Date, required: true }, method: oneOf(PAYMENT_METHODS, 'bank_transfer', { required: true }),
  reference: text({ maxlength: 120 }), notes: text({ maxlength: 1000 }), status: { type: String, enum: ['completed', 'void'], default: 'completed' },
}, { sorts: [{ date: -1 }], indexes: [{ invoice: 1 }, { isDeleted: 1, status: 1, date: 1, direction: 1, amount: 1 }] });

export const Tender = tenantModel('Tender', {
  title: reqText(), project: ref('Project', { required: true }), type: oneOf(['open', 'selective', 'negotiated'], 'open'),
  vendorType: oneOf(['contractor', 'supplier'], 'contractor'), estimatedValue: money(), securityDeposit: money(), publishDate: Date,
  submissionDeadline: { type: Date, required: true }, scope: text({ required: true }), eligibility: text(), awardedQuotation: ref('Quotation'),
  status: { type: String, enum: ['draft', 'published', 'evaluation', 'awarded', 'cancelled'], default: 'draft' },
});

export const Quotation = tenantModel('Quotation', {
  title: reqText(), tender: ref('Tender'), project: ref('Project', { required: true }), vendorType: oneOf(['contractor', 'supplier'], 'contractor', { required: true }),
  contractor: ref('Contractor', { required: [function (this: any) { return this.vendorType === 'contractor'; }, 'Select a contractor'] }),
  supplier: ref('Supplier', { required: [function (this: any) { return this.vendorType === 'supplier'; }, 'Select a supplier'] }),
  date: { type: Date, default: Date.now }, validUntil: { type: Date, required: true }, deliveryDays: { type: Number, min: 0, max: 3650 },
  items: requireItems(lineItem()), ...totals, notes: text(),
  status: { type: String, enum: ['draft', 'submitted', 'accepted', 'rejected'], default: 'draft' },
}, {
  indexes: [{ tender: 1 }],
  setup: (s) => s.pre('validate', function (this: any) { computeTotals(this); if (this.vendorType === 'contractor') this.supplier = undefined; else this.contractor = undefined; }),
});
