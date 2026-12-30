import { inDays, pricedLines, projectColumn, projectField, projectFilter, ResourceConfig, siteField, statusColumn, today } from '../../shared/resource-config';

export const PURCHASES: ResourceConfig = {
  key: 'purchases', title: 'Purchase orders', singular: 'Purchase order', icon: 'shopping_cart', titleKey: 'supplier', pdf: true, amountLabel: 'Order value', dateFilter: 'Ordered', searchHint: 'Order code or note',
  insight: { pipeline: ['draft', 'pending_approval', 'approved', 'ordered', 'partially_received', 'received', 'rejected', 'cancelled'], trend: { label: 'Orders placed per month', by: 'amount' } },
  highlights: [{ key: 'project', label: 'Project', type: 'ref' }, { key: 'orderDate', label: 'Ordered', type: 'date' }, { key: 'expectedDate', label: 'Expected', type: 'date' }, { key: 'total', label: 'Order value', type: 'money' }],
  columns: [{ key: 'code', label: 'Order', sortable: true }, { key: 'supplier', label: 'Supplier', type: 'ref' }, projectColumn, { key: 'expectedDate', label: 'Expected', type: 'date', sortable: true }, statusColumn, { key: 'total', label: 'Total', type: 'money', sortable: true }], filters: [projectFilter, { key: 'supplier', label: 'Supplier', ref: 'suppliers' }],
  sections: [{ title: 'Order', fields: [{ key: 'supplier', label: 'Supplier', type: 'ref', ref: 'suppliers', required: true }, projectField, siteField(true), { key: 'orderDate', label: 'Order date', type: 'date', default: today }, { key: 'expectedDate', label: 'Expected delivery', type: 'date', required: true, default: inDays(7) }, { key: 'notes', label: 'Notes to supplier', type: 'textarea' }] }, { title: 'Materials', fields: [pricedLines(true)] }],
  derived: [{ key: 'receivedDate', label: 'Fully received', type: 'date' }, { key: 'quotation', label: 'From quotation', type: 'ref', ref: 'quotations' }],
};
