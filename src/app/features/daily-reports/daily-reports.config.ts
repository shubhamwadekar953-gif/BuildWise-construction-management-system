import { projectColumn, projectField, projectFilter, ResourceConfig, siteField, statusColumn, today, UNITS } from '../../shared/resource-config';

export const DAILY_REPORTS: ResourceConfig = {
  key: 'daily-reports', title: 'Daily site reports', singular: 'Daily report', icon: 'summarize', titleKey: 'date', dateFilter: 'Date',
  insight: { split: { key: 'weather', label: 'Reports by weather' }, trend: { label: 'Reports per month', by: 'count' } },
  highlights: [{ key: 'project', label: 'Project', type: 'ref' }, { key: 'weather', label: 'Weather', type: 'enum' }, { key: 'temperature', label: 'Temperature (°C)', type: 'number' }, { key: 'labourCount', label: 'Labour', type: 'number' }, { key: 'delayHours', label: 'Hours lost', type: 'number' }],
  columns: [{ key: 'date', label: 'Date', type: 'date', sub: 'code', sortable: true }, projectColumn, { key: 'site', label: 'Site', type: 'ref' }, { key: 'progress', label: 'Progress', type: 'progress' }, { key: 'labourCount', label: 'Labour', type: 'number' }, { key: 'delayHours', label: 'Delay hours', type: 'number' }, { key: 'createdBy', label: 'Reported by', type: 'ref' }, statusColumn], filters: [projectFilter, { key: 'weather', label: 'Weather', options: ['clear', 'cloudy', 'rain', 'storm', 'extreme_heat'] }],
  emptyHint: 'One report per site and day. Approved reports update project progress.',
  sections: [
    { title: 'Report', fields: [projectField, siteField(true), { key: 'date', label: 'Date', type: 'date', required: true, default: today }, { key: 'weather', label: 'Weather', type: 'select', options: ['clear', 'cloudy', 'rain', 'storm', 'extreme_heat'], default: 'clear' }, { key: 'temperature', label: 'Temperature (°C)', type: 'number', min: -50, max: 60 }, { key: 'labourCount', label: 'Labour on site', type: 'number' }, { key: 'progress', label: 'Overall project progress %', type: 'percent' }, { key: 'delayHours', label: 'Hours lost', type: 'number', max: 24 }] },
    { title: 'Work done', fields: [{ key: 'workSummary', label: 'Summary of work', type: 'textarea', required: true }, { key: 'workItems', label: 'Measured work', type: 'lines', columns: [{ key: 'activity', label: 'Activity', required: true }, { key: 'quantity', label: 'Quantity', type: 'number' }, { key: 'unit', label: 'Unit', type: 'select', options: UNITS }, { key: 'location', label: 'Location' }] }, { key: 'issues', label: 'Issues and delays', type: 'textarea' }] },
  ],
};
