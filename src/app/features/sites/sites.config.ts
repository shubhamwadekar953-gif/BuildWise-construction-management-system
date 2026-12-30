import { addressFields, codeColumn, projectColumn, projectField, projectFilter, ResourceConfig, statusColumn } from '../../shared/resource-config';

export const SITES: ResourceConfig = {
  key: 'sites', title: 'Construction sites', singular: 'Site', icon: 'location_on', titleKey: 'name',
  insight: { due: { key: 'permitExpiry', label: 'Building permits', passed: 'Expired' } },
  highlights: [{ key: 'project', label: 'Project', type: 'ref' }, { key: 'supervisor', label: 'Supervisor', type: 'ref' }, { key: 'permitNumber', label: 'Permit' }, { key: 'permitExpiry', label: 'Permit expires', type: 'date' }, { key: 'area', label: 'Site area (sq m)', type: 'number' }],
  columns: [{ key: 'name', label: 'Site', sub: 'code', sortable: true }, projectColumn, { key: 'supervisor', label: 'Supervisor', type: 'ref' }, { key: 'city', label: 'City', sortable: true }, { key: 'permitExpiry', label: 'Permit expires', type: 'date', sortable: true }, statusColumn], filters: [projectFilter],
  sections: [
    { title: 'Site', fields: [{ key: 'name', label: 'Site name', required: true, wide: true }, projectField, { key: 'supervisor', label: 'Supervisor', type: 'ref', ref: 'users' }, { key: 'status', label: 'Status', type: 'select', options: ['active', 'inactive', 'closed'], default: 'active', required: true }, { key: 'startDate', label: 'Start date', type: 'date' }, { key: 'area', label: 'Area (sq m)', type: 'number' }, { key: 'permitNumber', label: 'Permit number' }, { key: 'permitExpiry', label: 'Permit expiry', type: 'date', hint: 'A reminder is sent 30 days before' }] },
    { title: 'Location and attendance area', fields: [...addressFields, { key: 'latitude', label: 'Latitude', type: 'number', min: -90, max: 90 }, { key: 'longitude', label: 'Longitude', type: 'number', min: -180, max: 180 }, { key: 'geofenceRadiusM', label: 'Check-in radius (m)', type: 'number', min: 20, max: 10000, hint: 'Leave empty to use the company default' }] },
  ],
  related: [{ title: 'Inventory', resource: 'inventory', param: 'site', columns: [{ key: 'material', label: 'Material', type: 'ref' }, { key: 'quantity', label: 'Quantity', type: 'number' }, { key: 'value', label: 'Value', type: 'money' }] }, { title: 'Labour', resource: 'labour', param: 'site', columns: [{ key: 'name', label: 'Worker', sub: 'code' }, { key: 'trade', label: 'Trade', type: 'enum' }, statusColumn] }, { title: 'Quality', resource: 'quality', param: 'site', columns: [codeColumn, { key: 'title', label: 'Inspection' }, statusColumn] }],
};
