import { Types } from 'mongoose';
import { hasPermission } from '../constants/permissions';
import type { Actor } from '../interfaces';
import type { ResourceDefinition } from '../interfaces/resource';
import { Project, User } from '../models';
import { forbidden } from '../utils/errors';
import { idOf } from '../utils/helpers';

export const can = (actor: Actor, permission: string) => hasPermission(actor.permissions, permission);
export function assertCan(actor: Actor, permission: string): void {
  if (!can(actor, permission)) throw forbidden();
}
export const subjectOf = (def: ResourceDefinition) => def.permission ?? def.key;

/** Projects a scoped user may see; `null` means every project of the tenant. */
export async function visibleProjectIds(actor: Actor): Promise<Types.ObjectId[] | null> {
  if (actor.scope === 'all') return null;
  // The promise is kept, so the parallel parts of one request share a single query.
  actor.projectIds ??= findProjectIds(actor);
  return actor.projectIds;
}
async function findProjectIds(actor: Actor): Promise<Types.ObjectId[]> {
  const filter: Record<string, unknown> = { company: actor.companyId, isDeleted: false };
  if (actor.scope === 'client') {
    if (!actor.clientId) return [];
    filter['client'] = actor.clientId;
  } else {
    filter['$or'] = [{ manager: actor.userId }, { team: actor.userId }];
  }
  return (await Project.find(filter).select('_id').lean()).map((p: any) => p._id);
}

export async function assertProjectAccess(actor: Actor, projectId: unknown): Promise<void> {
  const ids = await visibleProjectIds(actor);
  if (ids && !ids.some((i) => String(i) === idOf(projectId))) throw forbidden('You are not assigned to this project');
}

/** Tenant + row-level filter applied to every query on a resource. */
export async function scopeFilter(def: ResourceDefinition, actor: Actor): Promise<Record<string, unknown>[]> {
  const parts: Record<string, unknown>[] = [{ company: new Types.ObjectId(actor.companyId), isDeleted: false }];
  if (def.ownOnlyUnless && !can(actor, def.ownOnlyUnless)) parts.push({ createdBy: new Types.ObjectId(actor.userId) });
  if (actor.scope === 'client') {
    if (!def.clientFilter || !actor.clientId) throw forbidden();
    parts.push(def.clientFilter(actor));
  }
  const ids = await visibleProjectIds(actor);
  if (ids) {
    if (def.key === 'projects') parts.push({ _id: { $in: ids } });
    else if (def.model.schema.path('project')) parts.push({ project: { $in: actor.scope === 'client' ? ids : [...ids, null] } });
  }
  return parts;
}

/** Projects filter for hand-written aggregations. */
export async function projectMatch(actor: Actor, projectId?: string): Promise<Record<string, unknown>> {
  if (projectId) {
    await assertProjectAccess(actor, projectId);
    return { project: new Types.ObjectId(projectId) };
  }
  const ids = await visibleProjectIds(actor);
  return ids ? { project: { $in: ids } } : {};
}

/** Active users who hold a permission and can see the given project. */
export async function usersWithPermission(companyId: string, permission: string, projectId?: unknown): Promise<string[]> {
  const users = await User.find({ company: companyId, isActive: true, isDeleted: false }).select('role').populate('role', 'permissions scope').lean();
  const project: any = projectId ? await Project.findById(projectId).select('manager team').lean() : null;
  const members = new Set([idOf(project?.manager), ...(project?.team ?? []).map(idOf)]);
  return users
    .filter((u: any) => u.role && u.role.scope !== 'client' && hasPermission(u.role.permissions, permission) && (u.role.scope === 'all' || !project || members.has(idOf(u))))
    .map(idOf);
}
