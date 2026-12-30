import { COST_CATEGORIES, projectColumn, projectField, projectFilter, ResourceConfig, statusColumn } from '../../shared/resource-config';

export const BUDGETS: ResourceConfig = {
  key: 'budgets', title: 'Budgets', singular: 'Budget', icon: 'savings', titleKey: 'name', amountLabel: 'Total', description: 'Approving a new budget replaces the project’s previous one',
  insight: { pipeline: ['draft', 'pending_approval', 'approved', 'rejected', 'superseded'] },
  highlights: [{ key: 'project', label: 'Project', type: 'ref' }, { key: 'contingencyPercent', label: 'Contingency %', type: 'number' }, { key: 'total', label: 'Total', type: 'money' }],
  columns: [{ key: 'name', label: 'Budget', sub: 'code', sortable: true }, projectColumn, { key: 'contingencyPercent', label: 'Contingency %', type: 'number' }, statusColumn, { key: 'total', label: 'Total', type: 'money', sortable: true }], filters: [projectFilter],
  sections: [{ title: 'Budget', fields: [{ key: 'name', label: 'Name', required: true }, projectField, { key: 'contingencyPercent', label: 'Contingency %', type: 'percent', default: 5 }, { key: 'notes', label: 'Assumptions', type: 'textarea' }] }, { title: 'Cost lines', fields: [{ key: 'lines', label: 'Cost lines', type: 'lines', required: true, columns: [{ key: 'category', label: 'Category', type: 'select', options: COST_CATEGORIES, required: true }, { key: 'description', label: 'Description' }, { key: 'amount', label: 'Amount', type: 'money', required: true }] }] }],
};
