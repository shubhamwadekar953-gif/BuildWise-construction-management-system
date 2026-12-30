import type { Action, DashboardKind, DataScope } from '../interfaces';

export const ACTIONS: Action[] = ['read', 'create', 'update', 'delete', 'approve'];

/** Permission subjects, grouped the way the role editor displays them. */
export const PERMISSION_GROUPS: { group: string; subjects: { key: string; label: string; actions: Action[] }[] }[] = [
  {
    group: 'Projects & sites',
    subjects: [
      { key: 'projects', label: 'Projects', actions: ['read', 'create', 'update', 'delete'] },
      { key: 'sites', label: 'Construction sites', actions: ['read', 'create', 'update', 'delete'] },
      { key: 'daily-reports', label: 'Daily site reports', actions: ACTIONS },
      { key: 'schedule', label: 'Planning & scheduling', actions: ['read', 'create', 'update', 'delete'] },
      { key: 'tasks', label: 'Tasks', actions: ['read', 'create', 'update', 'delete'] },
      { key: 'work-orders', label: 'Work orders', actions: ACTIONS },
      { key: 'calendar', label: 'Calendar & events', actions: ['read', 'create', 'update', 'delete'] },
    ],
  },
  {
    group: 'People',
    subjects: [
      { key: 'employees', label: 'Employees', actions: ['read', 'create', 'update', 'delete'] },
      { key: 'contractors', label: 'Contractors', actions: ['read', 'create', 'update', 'delete'] },
      { key: 'clients', label: 'Clients', actions: ['read', 'create', 'update', 'delete'] },
      { key: 'architects', label: 'Architects', actions: ['read', 'create', 'update', 'delete'] },
      { key: 'engineers', label: 'Engineers', actions: ['read', 'create', 'update', 'delete'] },
      { key: 'labour', label: 'Labour', actions: ['read', 'create', 'update', 'delete'] },
      { key: 'attendance', label: 'Attendance', actions: ['read', 'create', 'update', 'delete'] },
    ],
  },
  {
    group: 'Materials & equipment',
    subjects: [
      { key: 'materials', label: 'Materials', actions: ['read', 'create', 'update', 'delete'] },
      { key: 'inventory', label: 'Inventory', actions: ['read', 'create'] },
      { key: 'purchases', label: 'Purchase orders', actions: ACTIONS },
      { key: 'suppliers', label: 'Suppliers', actions: ['read', 'create', 'update', 'delete'] },
      { key: 'equipment', label: 'Equipment & machinery', actions: ['read', 'create', 'update', 'delete'] },
      { key: 'maintenance', label: 'Maintenance', actions: ['read', 'create', 'update', 'delete'] },
    ],
  },
  {
    group: 'Commercial & finance',
    subjects: [
      { key: 'budgets', label: 'Budgets', actions: ACTIONS },
      { key: 'expenses', label: 'Expenses', actions: ACTIONS },
      { key: 'invoices', label: 'Invoices', actions: ACTIONS },
      { key: 'payments', label: 'Payments', actions: ['read', 'create', 'approve'] },
      { key: 'tenders', label: 'Tenders', actions: ACTIONS },
      { key: 'quotations', label: 'Quotations', actions: ACTIONS },
    ],
  },
  {
    group: 'Documents & compliance',
    subjects: [
      { key: 'documents', label: 'Documents', actions: ['read', 'create', 'update', 'delete'] },
      { key: 'drawings', label: 'Drawings & blueprints', actions: ACTIONS },
      { key: 'quality', label: 'Quality control', actions: ACTIONS },
      { key: 'safety', label: 'Safety', actions: ACTIONS },
    ],
  },
  {
    group: 'Engagement',
    subjects: [
      { key: 'communication', label: 'Communication', actions: ['read', 'create'] },
      { key: 'complaints', label: 'Complaints', actions: ['read', 'create', 'update', 'delete'] },
      { key: 'support', label: 'Support tickets', actions: ['read', 'create', 'update', 'delete'] },
      { key: 'reports', label: 'Reports & insights', actions: ['read'] },
    ],
  },
  {
    group: 'Administration',
    subjects: [
      { key: 'users', label: 'Users', actions: ['read', 'create', 'update', 'delete'] },
      { key: 'roles', label: 'Roles & permissions', actions: ['read', 'create', 'update', 'delete'] },
      { key: 'settings', label: 'Company settings', actions: ['read', 'update'] },
      { key: 'audit-logs', label: 'Audit log', actions: ['read'] },
    ],
  },
];

export const ALL_PERMISSIONS = PERMISSION_GROUPS.flatMap((g) =>
  g.subjects.flatMap((s) => s.actions.map((a) => `${s.key}:${a}`)),
);

/** `*` grants everything inside the tenant, `subject:*` everything on one subject. */
export function hasPermission(granted: string[], needed: string): boolean {
  return granted.includes('*') || granted.includes(needed) || granted.includes(`${needed.split(':')[0]}:*`);
}
export const isSuperset = (granted: string[], wanted: string[]) =>
  granted.includes('*') ||
  wanted.every((w) =>
    w === '*'
      ? false
      : w.endsWith(':*')
        ? granted.includes(w) || ALL_PERMISSIONS.filter((p) => p.startsWith(w.slice(0, -1))).every((p) => granted.includes(p))
        : hasPermission(granted, w),
  );

const read = (...s: string[]) => s.map((x) => `${x}:read`);
const edit = (...s: string[]) => s.flatMap((x) => [`${x}:read`, `${x}:create`, `${x}:update`]);
const full = (...s: string[]) => s.map((x) => `${x}:*`);

export interface RoleTemplate {
  key: string;
  name: string;
  description: string;
  scope: DataScope;
  dashboard: DashboardKind;
  permissions: string[];
}

export const SUPER_ADMIN = 'super_admin';

export const ROLE_TEMPLATES: RoleTemplate[] = [
  { key: SUPER_ADMIN, name: 'Super Admin', description: 'Platform operator. Manages every company.', scope: 'all', dashboard: 'admin', permissions: ['*'] },
  { key: 'admin', name: 'Company Admin', description: 'Full control inside the company.', scope: 'all', dashboard: 'admin', permissions: ['*'] },
  {
    key: 'project_manager', name: 'Project Manager', description: 'Runs assigned projects end to end.', scope: 'assigned', dashboard: 'project_manager',
    permissions: [
      ...full('projects', 'sites', 'daily-reports', 'schedule', 'tasks', 'work-orders', 'calendar', 'purchases', 'quality', 'safety', 'drawings', 'documents', 'maintenance', 'attendance', 'labour', 'tenders', 'quotations'),
      ...edit('budgets', 'expenses', 'materials', 'suppliers', 'contractors', 'equipment', 'complaints', 'support'), 'expenses:approve',
      ...full('inventory', 'communication'), ...read('invoices', 'payments', 'clients', 'employees', 'architects', 'engineers', 'reports'),
    ],
  },
  {
    key: 'site_engineer', name: 'Site Engineer', description: 'Runs day-to-day site execution.', scope: 'assigned', dashboard: 'site_engineer',
    permissions: [
      ...edit('daily-reports', 'tasks', 'attendance', 'quality', 'safety', 'expenses', 'purchases', 'labour', 'equipment', 'maintenance', 'calendar', 'documents'),
      ...full('inventory', 'communication'), ...read('projects', 'sites', 'schedule', 'materials', 'work-orders', 'drawings', 'contractors', 'suppliers'), 'support:read', 'support:create',
    ],
  },
  {
    key: 'site_supervisor', name: 'Site Supervisor', description: 'Records attendance, progress and material usage.', scope: 'assigned', dashboard: 'site_engineer',
    permissions: [
      ...edit('daily-reports', 'tasks', 'attendance', 'labour', 'safety'), ...full('inventory', 'communication'),
      ...read('projects', 'sites', 'materials', 'equipment', 'quality', 'drawings', 'schedule', 'calendar'), 'support:read', 'support:create',
    ],
  },
  {
    key: 'architect', name: 'Architect', description: 'Issues and revises drawings for assigned projects.', scope: 'assigned', dashboard: 'project_manager',
    permissions: [...edit('drawings', 'documents', 'tasks', 'calendar'), 'drawings:approve', ...full('communication'), ...read('projects', 'sites', 'schedule', 'quality'), 'support:read', 'support:create'],
  },
  {
    key: 'accountant', name: 'Accountant', description: 'Owns billing, payments and cost control.', scope: 'all', dashboard: 'accountant',
    permissions: [
      ...full('invoices', 'payments', 'expenses', 'budgets'), ...edit('documents', 'calendar'), ...full('communication'),
      ...read('projects', 'clients', 'suppliers', 'contractors', 'purchases', 'work-orders', 'quotations', 'employees', 'labour', 'attendance', 'reports', 'inventory', 'materials'), 'support:read', 'support:create',
    ],
  },
  {
    key: 'contractor', name: 'Contractor', description: 'Executes work orders on assigned projects.', scope: 'assigned', dashboard: 'site_engineer',
    permissions: [...read('projects', 'sites', 'work-orders', 'drawings', 'schedule', 'calendar'), ...edit('tasks', 'labour', 'attendance', 'daily-reports'), ...full('communication'), 'support:read', 'support:create'],
  },
  {
    key: 'client', name: 'Client', description: 'Views their own projects, bills and documents.', scope: 'client', dashboard: 'client',
    permissions: [...read('projects', 'documents', 'invoices', 'payments'), 'complaints:read', 'complaints:create', 'support:read', 'support:create'],
  },
];
