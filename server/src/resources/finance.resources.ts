import type { ResourceDefinition } from '../interfaces/resource';
import { Company, Expense, Invoice, Payment, Quotation, Tender, User } from '../models';
import { applyPayment, reversePayment } from '../services/billing.service';
import { notify } from '../services/notification.service';
import { acceptQuotation } from '../services/procurement.service';
import { conflict } from '../utils/errors';
import { idOf, oid, utcDay } from '../utils/helpers';
import { approvalFlow, EDITABLE } from './workflows';

const DERIVED = ['subtotal', 'taxTotal', 'total'];
const vendor = ['contractor', 'supplier'];

export const financeResources: ResourceDefinition[] = [
  {
    key: 'expenses', label: 'Expense', model: Expense, codePrefix: 'EXP', titleField: 'title', search: ['title', 'reference'], dateField: 'date', defaultSort: '-date', populate: ['project', 'supplier', 'createdBy'], sumField: 'total',
    readOnly: ['total'], editableIn: EDITABLE,
    transitions: approvalFlow,
    beforeTransition: async (doc, t) => {
      if (t.name !== 'submit') return;
      const company: any = await Company.findById(doc.company).select('settings').lean();
      const limit = company?.settings?.expenseAutoApproveBelow ?? 0;
      doc.$locals.autoApprove = limit > 0 && doc.total < limit;
    },
    afterTransition: async (doc) => {
      if (!doc.$locals.autoApprove) return;
      doc.$locals.autoApprove = false;
      doc.status = 'approved';
      doc.workflowLog.push({ action: 'approve', from: 'pending_approval', to: 'approved', byName: 'Automatic rule', at: new Date(), note: 'Below the auto-approval limit' });
      await doc.save();
    },
  },
  {
    key: 'invoices', label: 'Invoice', model: Invoice, codePrefix: 'INV', titleField: 'type', search: ['vendorInvoiceNo', 'notes'], dateField: 'issueDate', defaultSort: '-issueDate',
    populate: ['client', 'supplier', 'contractor', 'project', 'purchaseOrder', 'workOrder'], sumField: 'total', readOnly: [...DERIVED, 'paidAmount', 'balance'], editableIn: ['draft'],
    clientFilter: (a) => ({ type: 'receivable', client: oid(a.clientId), status: { $ne: 'draft' } }), clientHidden: ['category'],
    transitions: [
      { name: 'issue', label: 'Issue invoice', from: ['draft'], to: 'issued', permission: 'approve' },
      { name: 'cancel', label: 'Cancel', from: ['draft', 'issued'], to: 'cancelled', permission: 'approve', noteRequired: true },
    ],
    afterTransition: async (doc, t, actor) => {
      if (t.name !== 'issue' || doc.type !== 'receivable') return;
      const users = await User.find({ company: actor.companyId, client: doc.client, isActive: true, isDeleted: false } as any).select('_id').lean();
      await notify({ companyId: actor.companyId, userIds: users.map(idOf), title: `New invoice ${doc.code}`, body: `Amount ${doc.total}, due ${doc.dueDate.toISOString().slice(0, 10)}`, link: `/invoices/${idOf(doc)}`, email: true });
    },
  },
  {
    key: 'payments', label: 'Payment', model: Payment, codePrefix: 'PAY', titleField: 'direction', search: ['reference', 'notes'], dateField: 'date', defaultSort: '-date', populate: ['invoice', 'project', 'client', 'supplier', 'contractor'], sumField: 'amount',
    methods: ['create'], readOnly: ['direction', 'project', 'client', 'supplier', 'contractor'], beforeSave: applyPayment,
    clientFilter: (a) => ({ client: oid(a.clientId), direction: 'received' }),
    transitions: [{ name: 'void', label: 'Void payment', from: ['completed'], to: 'void', permission: 'approve', noteRequired: true }],
    beforeTransition: (doc, _t, actor) => reversePayment(doc, actor),
  },
  {
    key: 'tenders', label: 'Tender', model: Tender, codePrefix: 'TND', titleField: 'title', search: ['title'], dateField: 'submissionDeadline', populate: ['project', 'awardedQuotation'], sumField: 'estimatedValue', readOnly: ['awardedQuotation'], editableIn: ['draft'],
    transitions: [
      { name: 'publish', label: 'Publish', from: ['draft'], to: 'published', permission: 'approve' },
      { name: 'close_bidding', label: 'Close bidding', from: ['published'], to: 'evaluation', permission: 'update' },
      { name: 'cancel', label: 'Cancel', from: ['draft', 'published', 'evaluation'], to: 'cancelled', permission: 'approve', noteRequired: true },
    ],
    beforeTransition: async (doc, t) => {
      if (t.name !== 'publish') return;
      if (doc.submissionDeadline < utcDay()) throw conflict('The submission deadline is already past');
      doc.publishDate ??= new Date();
    },
  },
  {
    key: 'quotations', label: 'Quotation', model: Quotation, codePrefix: 'QTN', titleField: 'title', search: ['title'], dateField: 'date', populate: ['tender', 'project', ...vendor], sumField: 'total', readOnly: DERIVED, editableIn: ['draft'],
    transitions: [
      { name: 'submit', label: 'Submit', from: ['draft'], to: 'submitted', permission: 'update', requestsApproval: true },
      { name: 'accept', label: 'Accept & award', from: ['submitted'], to: 'accepted', permission: 'approve' },
      { name: 'reject', label: 'Reject', from: ['submitted'], to: 'rejected', permission: 'approve', noteRequired: true },
    ],
    beforeTransition: async (doc, t, actor) => {
      if (t.name === 'submit' && doc.tender) {
        const tender: any = await Tender.findById(doc.tender).lean();
        if (tender?.status !== 'published') throw conflict('The tender is not accepting quotations');
      }
      if (t.name === 'accept') {
        if (doc.validUntil < utcDay()) throw conflict('This quotation has expired');
        await acceptQuotation(doc, actor);
      }
    },
  },
];
