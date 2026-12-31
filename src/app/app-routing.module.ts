import { Location } from '@angular/common';
import { APP_INITIALIZER, NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { AuthGuard, GuestGuard } from './core/guards/guards';
import { RoutePreloader } from './core/services/route-preloader';
import { CreditsPage, ForbiddenPage, NotFoundPage } from './features/system/system.pages';
import { ShellComponent } from './layout/layout.components';
import { InstallPage } from './layout/mobile.components';

const routes: Routes = [
  { path: 'auth', canActivate: [GuestGuard], loadChildren: () => import('./features/auth/auth.module').then((m) => m.AuthModule) },
  {
    path: '', component: ShellComponent, canActivate: [AuthGuard], canActivateChild: [AuthGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      { path: 'dashboard', data: { crumb: 'Dashboard' }, title: 'Dashboard · BuildWise', loadChildren: () => import('./features/dashboard/dashboard.module').then((m) => m.DashboardModule) },
      { path: 'gallery', data: { crumb: 'Photo gallery', permission: 'projects:read' }, title: 'Photo gallery · BuildWise', loadChildren: () => import('./features/gallery/gallery.module').then((m) => m.GalleryModule) },
      { path: 'architects', data: { crumb: 'Architects', permission: 'architects:read' }, title: 'Architects · BuildWise', loadChildren: () => import('./features/architects/architects.module').then((m) => m.ArchitectsModule) },
      { path: 'attendance', data: { crumb: 'Attendance', permission: 'attendance:read' }, title: 'Attendance · BuildWise', loadChildren: () => import('./features/attendance/attendance.module').then((m) => m.AttendanceModule) },
      { path: 'budgets', data: { crumb: 'Budgets', permission: 'budgets:read' }, title: 'Budgets · BuildWise', loadChildren: () => import('./features/budgets/budgets.module').then((m) => m.BudgetsModule) },
      { path: 'calendar', data: { crumb: 'Calendar', permission: 'calendar:read' }, title: 'Calendar · BuildWise', loadChildren: () => import('./features/calendar/calendar.module').then((m) => m.CalendarModule) },
      { path: 'clients', data: { crumb: 'Clients', permission: 'clients:read' }, title: 'Clients · BuildWise', loadChildren: () => import('./features/clients/clients.module').then((m) => m.ClientsModule) },
      { path: 'complaints', data: { crumb: 'Complaints', permission: 'complaints:read' }, title: 'Complaints · BuildWise', loadChildren: () => import('./features/complaints/complaints.module').then((m) => m.ComplaintsModule) },
      { path: 'contractors', data: { crumb: 'Contractors', permission: 'contractors:read' }, title: 'Contractors · BuildWise', loadChildren: () => import('./features/contractors/contractors.module').then((m) => m.ContractorsModule) },
      { path: 'daily-reports', data: { crumb: 'Daily site reports', permission: 'daily-reports:read' }, title: 'Daily site reports · BuildWise', loadChildren: () => import('./features/daily-reports/daily-reports.module').then((m) => m.DailyReportsModule) },
      { path: 'documents', data: { crumb: 'Documents', permission: 'documents:read' }, title: 'Documents · BuildWise', loadChildren: () => import('./features/documents/documents.module').then((m) => m.DocumentsModule) },
      { path: 'drawings', data: { crumb: 'Drawings and blueprints', permission: 'drawings:read' }, title: 'Drawings and blueprints · BuildWise', loadChildren: () => import('./features/drawings/drawings.module').then((m) => m.DrawingsModule) },
      { path: 'employees', data: { crumb: 'Employees', permission: 'employees:read' }, title: 'Employees · BuildWise', loadChildren: () => import('./features/employees/employees.module').then((m) => m.EmployeesModule) },
      { path: 'engineers', data: { crumb: 'Engineers', permission: 'engineers:read' }, title: 'Engineers · BuildWise', loadChildren: () => import('./features/engineers/engineers.module').then((m) => m.EngineersModule) },
      { path: 'equipment', data: { crumb: 'Equipment and machinery', permission: 'equipment:read' }, title: 'Equipment and machinery · BuildWise', loadChildren: () => import('./features/equipment/equipment.module').then((m) => m.EquipmentModule) },
      { path: 'expenses', data: { crumb: 'Expenses', permission: 'expenses:read' }, title: 'Expenses · BuildWise', loadChildren: () => import('./features/expenses/expenses.module').then((m) => m.ExpensesModule) },
      { path: 'inventory', data: { crumb: 'Inventory', permission: 'inventory:read' }, title: 'Inventory · BuildWise', loadChildren: () => import('./features/inventory/inventory.module').then((m) => m.InventoryModule) },
      { path: 'invoices', data: { crumb: 'Invoices', permission: 'invoices:read' }, title: 'Invoices · BuildWise', loadChildren: () => import('./features/invoices/invoices.module').then((m) => m.InvoicesModule) },
      { path: 'labour', data: { crumb: 'Labour', permission: 'labour:read' }, title: 'Labour · BuildWise', loadChildren: () => import('./features/labour/labour.module').then((m) => m.LabourModule) },
      { path: 'maintenance', data: { crumb: 'Maintenance', permission: 'maintenance:read' }, title: 'Maintenance · BuildWise', loadChildren: () => import('./features/maintenance/maintenance.module').then((m) => m.MaintenanceModule) },
      { path: 'materials', data: { crumb: 'Materials', permission: 'materials:read' }, title: 'Materials · BuildWise', loadChildren: () => import('./features/materials/materials.module').then((m) => m.MaterialsModule) },
      { path: 'payments', data: { crumb: 'Payments', permission: 'payments:read' }, title: 'Payments · BuildWise', loadChildren: () => import('./features/payments/payments.module').then((m) => m.PaymentsModule) },
      { path: 'projects', data: { crumb: 'Projects', permission: 'projects:read' }, title: 'Projects · BuildWise', loadChildren: () => import('./features/projects/projects.module').then((m) => m.ProjectsModule) },
      { path: 'purchases', data: { crumb: 'Purchase orders', permission: 'purchases:read' }, title: 'Purchase orders · BuildWise', loadChildren: () => import('./features/purchases/purchases.module').then((m) => m.PurchasesModule) },
      { path: 'quality', data: { crumb: 'Quality control', permission: 'quality:read' }, title: 'Quality control · BuildWise', loadChildren: () => import('./features/quality/quality.module').then((m) => m.QualityModule) },
      { path: 'quotations', data: { crumb: 'Quotations', permission: 'quotations:read' }, title: 'Quotations · BuildWise', loadChildren: () => import('./features/quotations/quotations.module').then((m) => m.QuotationsModule) },
      { path: 'safety', data: { crumb: 'Safety', permission: 'safety:read' }, title: 'Safety · BuildWise', loadChildren: () => import('./features/safety/safety.module').then((m) => m.SafetyModule) },
      { path: 'schedule', data: { crumb: 'Planning and schedule', permission: 'schedule:read' }, title: 'Planning and schedule · BuildWise', loadChildren: () => import('./features/schedule/schedule.module').then((m) => m.ScheduleModule) },
      { path: 'sites', data: { crumb: 'Construction sites', permission: 'sites:read' }, title: 'Construction sites · BuildWise', loadChildren: () => import('./features/sites/sites.module').then((m) => m.SitesModule) },
      { path: 'stock-movements', data: { crumb: 'Stock movements', permission: 'inventory:read' }, title: 'Stock movements · BuildWise', loadChildren: () => import('./features/stock-movements/stock-movements.module').then((m) => m.StockMovementsModule) },
      { path: 'suppliers', data: { crumb: 'Suppliers', permission: 'suppliers:read' }, title: 'Suppliers · BuildWise', loadChildren: () => import('./features/suppliers/suppliers.module').then((m) => m.SuppliersModule) },
      { path: 'support', data: { crumb: 'Support', permission: 'support:read' }, title: 'Support · BuildWise', loadChildren: () => import('./features/support/support.module').then((m) => m.SupportModule) },
      { path: 'tasks', data: { crumb: 'Tasks', permission: 'tasks:read' }, title: 'Tasks · BuildWise', loadChildren: () => import('./features/tasks/tasks.module').then((m) => m.TasksModule) },
      { path: 'tenders', data: { crumb: 'Tenders', permission: 'tenders:read' }, title: 'Tenders · BuildWise', loadChildren: () => import('./features/tenders/tenders.module').then((m) => m.TendersModule) },
      { path: 'users', data: { crumb: 'Users', permission: 'users:read' }, title: 'Users · BuildWise', loadChildren: () => import('./features/users/users.module').then((m) => m.UsersModule) },
      { path: 'work-orders', data: { crumb: 'Work orders', permission: 'work-orders:read' }, title: 'Work orders · BuildWise', loadChildren: () => import('./features/work-orders/work-orders.module').then((m) => m.WorkOrdersModule) },
      { path: 'communication', data: { crumb: 'Messages', permission: 'communication:read' }, title: 'Messages · BuildWise', loadChildren: () => import('./features/communication/communication.module').then((m) => m.CommunicationModule) },
      { path: 'notifications', data: { crumb: 'Notifications' }, title: 'Notifications · BuildWise', loadChildren: () => import('./features/notifications/notifications.module').then((m) => m.NotificationsModule) },
      { path: 'approvals', data: { crumb: 'Approvals' }, title: 'Approvals · BuildWise', loadChildren: () => import('./features/approvals/approvals.module').then((m) => m.ApprovalsModule) },
      { path: 'reports', data: { crumb: 'Reports', permission: 'reports:read' }, title: 'Reports · BuildWise', loadChildren: () => import('./features/reports/reports.module').then((m) => m.ReportsModule) },
      { path: 'insights', data: { crumb: 'Insights', permission: 'reports:read' }, title: 'Insights · BuildWise', loadChildren: () => import('./features/insights/insights.module').then((m) => m.InsightsModule) },
      { path: 'roles', data: { crumb: 'Roles and permissions', permission: 'roles:read' }, title: 'Roles and permissions · BuildWise', loadChildren: () => import('./features/roles/roles.module').then((m) => m.RolesModule) },
      { path: 'companies', data: { crumb: 'Companies', superAdmin: true }, title: 'Companies · BuildWise', loadChildren: () => import('./features/companies/companies.module').then((m) => m.CompaniesModule) },
      { path: 'audit-logs', data: { crumb: 'Audit log', permission: 'audit-logs:read' }, title: 'Audit log · BuildWise', loadChildren: () => import('./features/audit-logs/audit-logs.module').then((m) => m.AuditLogsModule) },
      { path: 'settings', data: { crumb: 'Settings', permission: 'settings:read' }, title: 'Settings · BuildWise', loadChildren: () => import('./features/settings/settings.module').then((m) => m.SettingsModule) },
      { path: 'profile', data: { crumb: 'My profile' }, title: 'My profile · BuildWise', loadChildren: () => import('./features/profile/profile.module').then((m) => m.ProfileModule) },
      { path: 'install', component: InstallPage, data: { crumb: 'Mobile app' }, title: 'Mobile app · BuildWise' },
      { path: 'credits', component: CreditsPage, data: { crumb: 'Photo credits' }, title: 'Photo credits · BuildWise' },
      { path: 'forbidden', component: ForbiddenPage, title: 'No access · BuildWise' },
      { path: '**', component: NotFoundPage, title: 'Not found · BuildWise' },
    ],
  },
];

/** Fetches the code of the screen in the address while the session is still being checked, instead of after it. */
export function fetchFirstScreen(location: Location): () => void {
  return () => {
    const path = location.path().split(/[/?#]/)[1] || 'dashboard';
    const route = routes.concat(routes[1]!.children!).find((r) => r.path === path);
    // A failure is not final: the router asks for the file again and reports the problem itself.
    (route?.loadChildren?.() as Promise<unknown> | undefined)?.catch(() => undefined);
  };
}

@NgModule({
  imports: [RouterModule.forRoot(routes, { preloadingStrategy: RoutePreloader })], exports: [RouterModule],
  providers: [{ provide: APP_INITIALIZER, useFactory: fetchFirstScreen, deps: [Location], multi: true }],
})
export class AppRoutingModule {}
