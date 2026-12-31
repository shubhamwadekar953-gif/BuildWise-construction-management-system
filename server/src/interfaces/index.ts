import type { Types } from 'mongoose';

export type Action = 'read' | 'create' | 'update' | 'delete' | 'approve';
export type DataScope = 'all' | 'assigned' | 'client';
export type DashboardKind = 'admin' | 'project_manager' | 'site_engineer' | 'accountant' | 'client';

/** Authenticated caller. `companyId` is the tenant every query is scoped to. */
export interface Actor {
  userId: string;
  name: string;
  email: string;
  companyId: string;
  homeCompanyId: string;
  roleKey: string;
  roleName: string;
  permissions: string[];
  scope: DataScope;
  dashboard: DashboardKind;
  clientId?: string;
  isSuperAdmin: boolean;
  ip?: string;
  /** Memoised list of projects visible to scoped users. */
  projectIds?: Promise<Types.ObjectId[]>;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      actor: Actor;
    }
  }
}
