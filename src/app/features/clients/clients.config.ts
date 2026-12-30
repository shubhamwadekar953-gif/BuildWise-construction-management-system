import { addressFields, contactColumns, contactFields, ResourceConfig, statusColumn } from '../../shared/resource-config';

export const CLIENTS: ResourceConfig = {
  key: 'clients', title: 'Clients', singular: 'Client', icon: 'handshake', titleKey: 'name',
  cards: { layout: 'person', sub: { key: 'type', label: 'Type', type: 'enum' }, facts: [{ key: 'contactPerson', label: 'Contact' }, { key: 'phone', label: 'Phone' }, { key: 'email', label: 'E-mail' }, { key: 'city', label: 'City' }] },
  highlights: [{ key: 'type', label: 'Type', type: 'enum' }, { key: 'contactPerson', label: 'Contact' }, { key: 'phone', label: 'Phone' }, { key: 'city', label: 'City' }],
  columns: [{ key: 'name', label: 'Client', sub: 'code', sortable: true }, { key: 'type', label: 'Type', type: 'enum' }, ...contactColumns, statusColumn], filters: [{ key: 'type', label: 'Type', options: ['individual', 'company', 'government'] }],
  sections: [{ title: 'Client', fields: [{ key: 'name', label: 'Name', required: true, wide: true }, { key: 'type', label: 'Type', type: 'select', options: ['individual', 'company', 'government'], default: 'company' }, ...contactFields, { key: 'taxId', label: 'Tax ID' }, { key: 'status', label: 'Status', type: 'select', options: ['active', 'inactive'], default: 'active', required: true }] }, { title: 'Address', fields: [...addressFields, { key: 'notes', label: 'Notes', type: 'textarea' }] }],
  related: [{ title: 'Projects', resource: 'projects', param: 'client', columns: [{ key: 'name', label: 'Project', sub: 'code' }, statusColumn, { key: 'progress', label: 'Progress', type: 'progress' }, { key: 'contractValue', label: 'Contract value', type: 'money' }] }, { title: 'Invoices', resource: 'invoices', param: 'client', columns: [{ key: 'code', label: 'Invoice' }, statusColumn, { key: 'dueDate', label: 'Due', type: 'date' }, { key: 'balance', label: 'Balance', type: 'money' }] }],
};
