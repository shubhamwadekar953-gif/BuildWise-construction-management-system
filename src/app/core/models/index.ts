/** API records are schema-driven; screens address their fields by configuration. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Rec = any;

export interface Page<T = Rec> { items: T[]; total: number; page: number; pageSize: number; }
export interface Stats { total: number; amount: number | null; byStatus: { status: string; count: number; amount: number }[]; }
export interface FieldIssue { field: string; message: string; }
export interface ApiError { status: number; code: string; message: string; errors: FieldIssue[]; }
export type DashboardKind = 'admin' | 'project_manager' | 'site_engineer' | 'accountant' | 'client';

export interface CurrentUser {
  _id: string; name: string; email: string; phone?: string; jobTitle?: string; emailNotifications: boolean; lastLoginAt?: string;
  role: { key: string; name: string; scope: 'all' | 'assigned' | 'client'; dashboard: DashboardKind };
  permissions: string[]; clientId?: string; isSuperAdmin: boolean; homeCompanyId: string;
  company: { _id: string; name: string; currency: string; settings: { defaultTaxRate: number; invoiceTermsDays: number } };
}
export interface LookupOption { _id: string; label: string; code?: string; hint?: string; unit?: string; rate?: number; project?: string; }
export interface AppNotification { _id: string; title: string; body?: string; kind: 'info' | 'approval' | 'alert' | 'reminder' | 'message'; link?: string; readAt?: string; createdAt: string; }
export interface TransitionInfo { name: string; label: string; to: string; noteRequired: boolean; }
