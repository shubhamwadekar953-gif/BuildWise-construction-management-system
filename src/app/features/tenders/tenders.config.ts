import { projectColumn, projectField, projectFilter, ResourceConfig, statusColumn } from '../../shared/resource-config';

export const TENDERS: ResourceConfig = {
  key: 'tenders', title: 'Tenders', singular: 'Tender', icon: 'gavel', titleKey: 'title', amountLabel: 'Estimated value',
  insight: { pipeline: ['draft', 'published', 'evaluation', 'awarded', 'cancelled'] },
  highlights: [{ key: 'project', label: 'Project', type: 'ref' }, { key: 'type', label: 'Type', type: 'enum' }, { key: 'submissionDeadline', label: 'Deadline', type: 'date' }, { key: 'estimatedValue', label: 'Estimate', type: 'money' }],
  columns: [{ key: 'title', label: 'Tender', sub: 'code', sortable: true }, projectColumn, { key: 'type', label: 'Type', type: 'enum' }, { key: 'submissionDeadline', label: 'Deadline', type: 'date', sortable: true }, statusColumn, { key: 'estimatedValue', label: 'Estimate', type: 'money', sortable: true }], filters: [projectFilter],
  sections: [{ title: 'Tender', fields: [{ key: 'title', label: 'Title', required: true, wide: true }, projectField, { key: 'type', label: 'Type', type: 'select', options: ['open', 'selective', 'negotiated'], default: 'open' }, { key: 'vendorType', label: 'Bidders', type: 'select', options: ['contractor', 'supplier'], default: 'contractor' }, { key: 'estimatedValue', label: 'Estimated value', type: 'money' }, { key: 'securityDeposit', label: 'Security deposit', type: 'money' }, { key: 'publishDate', label: 'Publish date', type: 'date' }, { key: 'submissionDeadline', label: 'Submission deadline', type: 'date', required: true }, { key: 'scope', label: 'Scope of work', type: 'textarea', required: true }, { key: 'eligibility', label: 'Eligibility', type: 'textarea' }] }],
  derived: [{ key: 'awardedQuotation', label: 'Awarded to', type: 'ref', ref: 'quotations' }],
};
