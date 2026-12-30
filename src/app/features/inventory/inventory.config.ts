import { projectFilter, ResourceConfig } from '../../shared/resource-config';

export const INVENTORY: ResourceConfig = {
  key: 'inventory', title: 'Inventory', singular: 'Stock balance', icon: 'inventory_2', titleKey: 'material', noCreate: true, noEdit: true, comments: false, attachments: false, amountLabel: 'Stock value', description: 'Current quantity and value of materials at each site',
  views: [{ label: 'Stock movements', link: '/stock-movements', icon: 'swap_horiz' }], emptyHint: 'Stock appears here when purchase orders are received or receipts are recorded.',
  highlights: [{ key: 'site', label: 'Site', type: 'ref' }, { key: 'quantity', label: 'Quantity', type: 'number' }, { key: 'avgRate', label: 'Average rate', type: 'money' }, { key: 'value', label: 'Value', type: 'money' }],
  columns: [{ key: 'material', label: 'Material', type: 'ref', sub: 'material.code' }, { key: 'site', label: 'Site', type: 'ref' }, { key: 'quantity', label: 'Quantity', type: 'number', sortable: true }, { key: 'material.unit', label: 'Unit', type: 'enum' }, { key: 'avgRate', label: 'Average rate', type: 'money' }, { key: 'value', label: 'Value', type: 'money', sortable: true }, { key: 'updatedAt', label: 'Last change', type: 'date', sortable: true }],
  filters: [{ key: 'material', label: 'Material', ref: 'materials' }, { key: 'site', label: 'Site', ref: 'sites' }, projectFilter], sections: [],
  derived: [{ key: 'site', label: 'Site', type: 'ref', ref: 'sites' }, { key: 'project', label: 'Project', type: 'ref', ref: 'projects' }, { key: 'quantity', label: 'Quantity', type: 'number' }, { key: 'avgRate', label: 'Average rate', type: 'money' }, { key: 'value', label: 'Value', type: 'money' }],
};
