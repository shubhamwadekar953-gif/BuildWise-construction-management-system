import type { Actor } from '../interfaces';
import { AuditLog } from '../models';

const IGNORED = new Set(['_id', '__v', 'createdAt', 'updatedAt', 'updatedBy', 'createdBy', 'company', 'workflowLog', 'password', 'isDeleted', 'deletedAt', 'storageKey', 'versions']);
const plain = (v: unknown) => (v === undefined ? null : JSON.parse(JSON.stringify(v)));

export function diff(before: any, after: any) {
  const a = plain(before) ?? {};
  const b = plain(after) ?? {};
  return [...new Set([...Object.keys(a), ...Object.keys(b)])]
    .filter((k) => !IGNORED.has(k) && JSON.stringify(a[k] ?? null) !== JSON.stringify(b[k] ?? null))
    .map((field) => ({ field, from: a[field] ?? null, to: b[field] ?? null }));
}

export async function audit(
  actor: Actor,
  action: string,
  resource: string,
  record: { _id?: unknown; label?: string } | null,
  extra: { changes?: unknown[]; note?: string } = {},
): Promise<void> {
  await AuditLog.create({ company: actor.companyId, user: actor.userId, userName: actor.name, action, resource, recordId: record?._id, label: record?.label, ip: actor.ip, ...extra } as any);
}
