import { pricedLines, projectColumn, projectField, projectFilter, ResourceConfig, siteField, statusColumn, today } from '../../shared/resource-config';

export const WORK_ORDERS: ResourceConfig = {
  key: 'work-orders', title: 'Work orders', singular: 'Work order', icon: 'assignment', titleKey: 'title', pdf: true, amountLabel: 'Total value',
  insight: { pipeline: ['draft', 'pending_approval', 'approved', 'in_progress', 'completed', 'rejected', 'cancelled'] },
  highlights: [{ key: 'contractor', label: 'Contractor', type: 'ref' }, { key: 'project', label: 'Project', type: 'ref' }, { key: 'startDate', label: 'Start', type: 'date' }, { key: 'endDate', label: 'Finish', type: 'date' }, { key: 'total', label: 'Value', type: 'money' }],
  columns: [{ key: 'title', label: 'Work order', sub: 'code', sortable: true }, projectColumn, { key: 'contractor', label: 'Contractor', type: 'ref' }, { key: 'endDate', label: 'Finish', type: 'date', sortable: true }, statusColumn, { key: 'total', label: 'Value', type: 'money', sortable: true }], filters: [projectFilter, { key: 'contractor', label: 'Contractor', ref: 'contractors' }],
  sections: [{ title: 'Work order', fields: [{ key: 'title', label: 'Title', required: true, wide: true }, projectField, siteField(), { key: 'contractor', label: 'Contractor', type: 'ref', ref: 'contractors', required: true }, { key: 'startDate', label: 'Start', type: 'date', required: true, default: today }, { key: 'endDate', label: 'Finish', type: 'date', required: true }, { key: 'retentionPercent', label: 'Retention %', type: 'percent', default: 5 }, { key: 'description', label: 'Scope of work', type: 'textarea' }] }, { title: 'Rates and quantities', fields: [pricedLines()] }],
};
