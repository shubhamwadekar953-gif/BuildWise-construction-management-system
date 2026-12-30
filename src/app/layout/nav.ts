export interface NavItem { label: string; icon: string; link: string; permission?: string; superAdmin?: boolean; staffOnly?: boolean; }
export interface NavGroup { label: string; items: NavItem[]; }

export const NAV: NavGroup[] = [
  { label: '', items: [
    { label: 'Dashboard', icon: 'space_dashboard', link: '/dashboard' }, { label: 'Approvals', icon: 'fact_check', link: '/approvals', staffOnly: true },
    { label: 'Calendar', icon: 'calendar_month', link: '/calendar', permission: 'calendar:read' }, { label: 'Messages', icon: 'forum', link: '/communication', permission: 'communication:read' },
  ] },
  { label: 'Projects', items: [
    { label: 'Projects', icon: 'apartment', link: '/projects', permission: 'projects:read' }, { label: 'Photo gallery', icon: 'photo_library', link: '/gallery', permission: 'projects:read' }, { label: 'Sites', icon: 'location_on', link: '/sites', permission: 'sites:read' }, { label: 'Planning', icon: 'view_timeline', link: '/schedule', permission: 'schedule:read' },
    { label: 'Tasks', icon: 'task_alt', link: '/tasks', permission: 'tasks:read' }, { label: 'Daily reports', icon: 'summarize', link: '/daily-reports', permission: 'daily-reports:read' }, { label: 'Work orders', icon: 'assignment', link: '/work-orders', permission: 'work-orders:read' },
  ] },
  { label: 'People', items: [
    { label: 'Attendance', icon: 'how_to_reg', link: '/attendance', permission: 'attendance:read' }, { label: 'Labour', icon: 'engineering', link: '/labour', permission: 'labour:read' }, { label: 'Employees', icon: 'badge', link: '/employees', permission: 'employees:read' },
    { label: 'Contractors', icon: 'handyman', link: '/contractors', permission: 'contractors:read' }, { label: 'Clients', icon: 'handshake', link: '/clients', permission: 'clients:read' }, { label: 'Architects', icon: 'architecture', link: '/architects', permission: 'architects:read' }, { label: 'Engineers', icon: 'square_foot', link: '/engineers', permission: 'engineers:read' },
  ] },
  { label: 'Materials & equipment', items: [
    { label: 'Inventory', icon: 'inventory_2', link: '/inventory', permission: 'inventory:read' }, { label: 'Materials', icon: 'category', link: '/materials', permission: 'materials:read' }, { label: 'Purchase orders', icon: 'shopping_cart', link: '/purchases', permission: 'purchases:read' },
    { label: 'Suppliers', icon: 'local_shipping', link: '/suppliers', permission: 'suppliers:read' }, { label: 'Equipment', icon: 'precision_manufacturing', link: '/equipment', permission: 'equipment:read' }, { label: 'Maintenance', icon: 'build', link: '/maintenance', permission: 'maintenance:read' },
  ] },
  { label: 'Finance', items: [
    { label: 'Budgets', icon: 'savings', link: '/budgets', permission: 'budgets:read' }, { label: 'Expenses', icon: 'receipt', link: '/expenses', permission: 'expenses:read' }, { label: 'Invoices', icon: 'request_quote', link: '/invoices', permission: 'invoices:read' },
    { label: 'Payments', icon: 'payments', link: '/payments', permission: 'payments:read' }, { label: 'Tenders', icon: 'gavel', link: '/tenders', permission: 'tenders:read' }, { label: 'Quotations', icon: 'price_check', link: '/quotations', permission: 'quotations:read' },
  ] },
  { label: 'Documents & compliance', items: [
    { label: 'Documents', icon: 'folder', link: '/documents', permission: 'documents:read' }, { label: 'Drawings', icon: 'draw', link: '/drawings', permission: 'drawings:read' }, { label: 'Quality', icon: 'verified', link: '/quality', permission: 'quality:read' }, { label: 'Safety', icon: 'health_and_safety', link: '/safety', permission: 'safety:read' },
  ] },
  { label: 'Service', items: [{ label: 'Complaints', icon: 'report', link: '/complaints', permission: 'complaints:read' }, { label: 'Support', icon: 'support_agent', link: '/support', permission: 'support:read' }] },
  { label: 'Analysis', items: [{ label: 'Reports', icon: 'bar_chart', link: '/reports', permission: 'reports:read' }, { label: 'Insights', icon: 'insights', link: '/insights', permission: 'reports:read' }] },
  { label: 'Administration', items: [
    { label: 'Users', icon: 'group', link: '/users', permission: 'users:read' }, { label: 'Roles', icon: 'admin_panel_settings', link: '/roles', permission: 'roles:read' }, { label: 'Companies', icon: 'domain', link: '/companies', superAdmin: true },
    { label: 'Audit log', icon: 'history', link: '/audit-logs', permission: 'audit-logs:read' }, { label: 'Settings', icon: 'settings', link: '/settings', permission: 'settings:read' },
  ] },
];
