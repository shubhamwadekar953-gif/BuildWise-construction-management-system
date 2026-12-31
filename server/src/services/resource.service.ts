import { Types } from 'mongoose';
import { afterCommit, inTransaction } from '../config/database';
import type { Actor, Paginated } from '../interfaces';
import type { ResourceDefinition } from '../interfaces/resource';
import { Counter } from '../models';
import { resources } from '../resources/registry';
import { emitChange } from '../sockets/hub';
import { badRequest, conflict, FieldError, forbidden, invalid, notFound } from '../utils/errors';
import { addDays, escapeRegex, humanize, idOf, utcDay } from '../utils/helpers';
import { assertCan, assertProjectAccess, can, scopeFilter, subjectOf, usersWithPermission } from './access.service';
import { audit, diff } from './audit.service';
import { notify } from './notification.service';

type Query = Record<string, unknown>;
const SYSTEM_FIELDS = ['_id', '__v', 'company', 'code', 'createdBy', 'updatedBy', 'createdAt', 'updatedAt', 'isDeleted', 'deletedAt', 'workflowLog', 'versions'];
const RESERVED_QUERY = new Set(['page', 'pageSize', 'sort', 'search', 'from', 'to', 'overdue', 'format', 'group', 'due', 'trend']);
const MAX_PAGE = 100;
/** People and machines move between projects, so they may be referenced across them. */
const POOLED = new Set(['Employee', 'Labour', 'Equipment']);

export const labelOf = (def: ResourceDefinition, doc: any): string => {
  const title = doc?.[def.titleField];
  const name = title && typeof title === 'object' ? title.name ?? title.title ?? title.code : title;
  return [doc?.code, name].filter(Boolean).join(' · ') || idOf(doc);
};

export async function nextCode(companyId: string, prefix: string): Promise<string> {
  const c = await Counter.findOneAndUpdate({ company: companyId, prefix }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: 'after' });
  return `${prefix}-${String(c.seq).padStart(4, '0')}`;
}

/* ---------- field visibility ---------- */

export function hiddenFields(def: ResourceDefinition, actor: Actor): string[] {
  const hidden = [...(def.secretFields ?? [])];
  hidden.push(...(def.protectedFields ?? []).filter((p) => !can(actor, p.permission)).flatMap((p) => p.fields));
  if (actor.scope === 'client') hidden.push('workflowLog', ...(def.clientHidden ?? []));
  return hidden;
}
function present(def: ResourceDefinition, actor: Actor, doc: any): any {
  const out = typeof doc?.toObject === 'function' ? doc.toObject() : doc;
  for (const f of hiddenFields(def, actor)) delete out[f];
  return out;
}

export function writableFields(def: ResourceDefinition): string[] {
  const top = new Set(Object.keys(def.model.schema.paths).map((p) => p.split('.')[0]));
  const blocked = new Set([...SYSTEM_FIELDS, ...(def.readOnly ?? []), ...(def.transitions ? ['status'] : [])]);
  return [...top].filter((p) => !blocked.has(p));
}
function pickWritable(def: ResourceDefinition, actor: Actor, body: Query): Query {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw badRequest('Request body must be an object');
  const hidden = new Set(hiddenFields(def, actor).filter((h) => !def.secretFields?.includes(h)));
  const out: Query = {};
  for (const f of writableFields(def)) {
    if (!(f in body) || hidden.has(f)) continue;
    const v = body[f];
    if ((v === '' || v === null) && def.secretFields?.includes(f)) continue; // blank password box = keep the current one
    // Blank strings from form inputs mean "no value".
    out[f] = v === '' || v === null ? undefined : v;
  }
  return out;
}

/* ---------- references ---------- */

interface RefPath { path: string; ref: string; nested?: string }
const refCache = new Map<string, RefPath[]>();
export function refPaths(def: ResourceDefinition): RefPath[] {
  let list = refCache.get(def.key);
  if (list) return list;
  list = [];
  for (const [path, type] of Object.entries<any>(def.model.schema.paths)) {
    if (SYSTEM_FIELDS.includes(path.split('.')[0]!)) continue;
    const direct = type.options?.ref ?? type.embeddedSchemaType?.options?.ref ?? (Array.isArray(type.options?.type) ? type.options.type[0]?.ref : undefined);
    if (typeof direct === 'string') list.push({ path, ref: direct });
    else if (type.schema) for (const [np, nt] of Object.entries<any>(type.schema.paths)) if (nt.options?.ref) list.push({ path, nested: np, ref: nt.options.ref });
  }
  refCache.set(def.key, list);
  return list;
}

/** Every referenced record must exist, belong to the caller's company and be inside their project scope. */
async function assertReferences(def: ResourceDefinition, doc: any, actor: Actor): Promise<void> {
  const errors: FieldError[] = [];
  for (const { path, nested, ref } of refPaths(def)) {
    if (!doc.isNew && !doc.isModified(path)) continue;
    const raw = doc.get(path);
    const values = (nested ? (raw ?? []).map((r: any) => r[nested]) : Array.isArray(raw) ? raw : [raw]).filter(Boolean).map(idOf);
    const unique = [...new Set<string>(values)];
    if (!unique.length) continue;
    const Model = def.model.db.model(ref);
    const filter: Query = { _id: { $in: unique }, company: actor.companyId };
    if (Model.schema.path('isDeleted')) filter['isDeleted'] = false;
    if ((await Model.countDocuments(filter as any)) !== unique.length) errors.push({ field: path, message: `${humanize(path)} was not found` });
    else if (ref === 'Project') { for (const id of unique) await assertProjectAccess(actor, id); }
    else if (Model.schema.path('project')) {
      // Records tied to a project must match this record's project and be visible to the caller.
      for (const target of await Model.find({ _id: { $in: unique } } as any).select('project').lean() as any[]) {
        if (!target.project) continue;
        await assertProjectAccess(actor, target.project);
        const own = def.model.schema.path('project') && !POOLED.has(ref) ? doc.get('project') : null;
        if (own && idOf(own) !== idOf(target.project)) errors.push({ field: path, message: `${humanize(path)} belongs to another project` });
      }
    }
  }
  if (errors.length) throw invalid(errors);
}

/* ---------- reading ---------- */

function castFilter(def: ResourceDefinition, key: string, value: unknown): unknown {
  const type: any = def.model.schema.path(key);
  const values = String(value).split(',').filter(Boolean);
  if (!values.length) return undefined;
  const instance = type.instance === 'Array' ? (type.embeddedSchemaType?.instance ?? 'String') : type.instance;
  const cast = values.map((v) => {
    if (instance === 'ObjectId') {
      if (!Types.ObjectId.isValid(v)) throw badRequest(`Invalid value for ${key}`);
      return new Types.ObjectId(v);
    }
    if (instance === 'Boolean') return v === 'true';
    if (instance === 'Number') { const n = Number(v); if (Number.isNaN(n)) throw badRequest(`Invalid value for ${key}`); return n; }
    if (instance === 'Date') { const d = new Date(v); if (Number.isNaN(d.getTime())) throw badRequest(`Invalid value for ${key}`); return d; }
    return v;
  });
  return cast.length === 1 ? cast[0] : { $in: cast };
}

export async function buildFilter(def: ResourceDefinition, actor: Actor, query: Query): Promise<Record<string, any>> {
  const parts: Query[] = await scopeFilter(def, actor);
  const hidden = new Set(hiddenFields(def, actor));
  for (const [key, value] of Object.entries(query)) {
    if (RESERVED_QUERY.has(key) || value === undefined || value === '' || hidden.has(key)) continue;
    if (['company', 'isDeleted'].includes(key) || !def.model.schema.path(key)) throw badRequest(`Unknown filter "${key}"`);
    const cast = castFilter(def, key, value);
    if (cast !== undefined) parts.push({ [key]: cast });
  }
  const search = typeof query['search'] === 'string' ? query['search'].trim().slice(0, 100) : '';
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    parts.push({ $or: ['code', ...def.search].map((f) => ({ [f]: rx })) });
  }
  const range: Query = {};
  for (const [q, op] of [['from', '$gte'], ['to', '$lte']] as const) {
    if (!query[q]) continue;
    const d = new Date(String(query[q]));
    if (Number.isNaN(d.getTime())) throw badRequest(`Invalid "${q}" date`);
    if (q === 'to' && String(query[q]).length === 10) d.setUTCHours(23, 59, 59, 999);
    range[op] = d;
  }
  if (Object.keys(range).length) parts.push({ [def.dateField ?? 'createdAt']: range });
  if (query['overdue'] === 'true') {
    if (def.key === 'invoices') parts.push({ dueDate: { $lt: new Date() }, status: { $in: ['issued', 'partially_paid'] } });
    if (def.key === 'tasks') parts.push({ dueDate: { $lt: new Date() }, status: { $ne: 'done' } });
  }
  return { $and: parts };
}

function parseSort(def: ResourceDefinition, actor: Actor, sort: unknown): Record<string, 1 | -1> {
  const s = typeof sort === 'string' && sort ? sort : (def.defaultSort ?? '-createdAt');
  const field = s.replace(/^-/, '');
  if (!def.model.schema.path(field) || hiddenFields(def, actor).includes(field)) throw badRequest(`Cannot sort by "${field}"`);
  return { [field]: s.startsWith('-') ? -1 : 1, _id: -1 };
}

const REF_FIELDS = 'name title code email unit jobTitle status currency discipline mime size';
const populated = (q: any, def: ResourceDefinition) => {
  for (const p of def.populate ?? []) q = q.populate(p, REF_FIELDS);
  return q;
};

/** The first records that match, without counting the rest. Used where only a handful is shown. */
export async function firstFew(def: ResourceDefinition, actor: Actor, query: Query, limit: number, fields: string): Promise<any[]> {
  assertCan(actor, `${subjectOf(def)}:read`);
  const q = def.model.find(await buildFilter(def, actor, query)).select(fields).sort(parseSort(def, actor, query['sort'])).limit(limit);
  const items: any[] = await (def.populate?.includes(def.titleField) ? q.populate(def.titleField, REF_FIELDS) : q).lean();
  return items.map((i) => present(def, actor, i));
}

export async function list(def: ResourceDefinition, actor: Actor, query: Query, limit = MAX_PAGE): Promise<Paginated<any>> {
  assertCan(actor, `${subjectOf(def)}:read`);
  const page = Math.max(1, Math.floor(Number(query['page']) || 1));
  const pageSize = Math.min(limit, Math.max(1, Math.floor(Number(query['pageSize']) || 20)));
  const filter = await buildFilter(def, actor, query);
  const sort = parseSort(def, actor, query['sort']);
  const [items, total] = await Promise.all([
    populated(def.model.find(filter).select('-versions -workflowLog').sort(sort).skip((page - 1) * pageSize).limit(pageSize), def).lean(),
    def.model.countDocuments(filter),
  ]);
  return { items: items.map((i: any) => present(def, actor, i)), total, page, pageSize };
}

export async function stats(def: ResourceDefinition, actor: Actor, query: Query) {
  assertCan(actor, `${subjectOf(def)}:read`);
  const $match = await buildFilter(def, actor, query);
  const sumField = def.sumField && !hiddenFields(def, actor).includes(def.sumField) ? def.sumField : undefined;
  const rows = await def.model.aggregate([
    { $match },
    { $group: { _id: def.model.schema.path('status') ? '$status' : null, count: { $sum: 1 }, amount: { $sum: sumField ? `$${sumField}` : 0 } } },
  ]);
  const extra = await breakdowns(def, actor, query, $match, sumField);
  return {
    ...extra,
    total: rows.reduce((a: number, r: any) => a + r.count, 0),
    amount: sumField ? rows.reduce((a: number, r: any) => a + r.amount, 0) : null,
    byStatus: rows.filter((r: any) => r._id).map((r: any) => ({ status: r._id, count: r.count, amount: r.amount })),
  };
}

/** Records in these states no longer have a deadline. */
const FINISHED = ['paid', 'void', 'cancelled', 'completed', 'done', 'passed', 'closed', 'resolved', 'accepted', 'awarded', 'rejected', 'superseded', 'retired', 'inactive'];
/** Optional figures behind the summary above a list: by category, by due date and by month. */
async function breakdowns(def: ResourceDefinition, actor: Actor, query: Query, $match: Query, sumField?: string) {
  const hidden = hiddenFields(def, actor);
  const path = (name: unknown, instance: string): string | undefined => {
    if (!name) return undefined;
    const p: any = typeof name === 'string' && !hidden.includes(name) ? def.model.schema.path(name) : undefined;
    if (p?.instance !== instance || (instance === 'String' && !p.enumValues?.length)) throw badRequest(`Cannot group by "${String(name)}"`);
    return name as string;
  };
  const group = path(query['group'], 'String');
  const due = path(query['due'], 'Date');
  const amount = { $sum: sumField ? `$${sumField}` : 0 };
  const out: Record<string, unknown> = {};
  if (group) out['groups'] = (await def.model.aggregate([{ $match }, { $group: { _id: `$${group}`, count: { $sum: 1 }, amount } }, { $sort: { amount: -1, count: -1 } }] as any)).map((r: any) => ({ key: r._id ?? 'other', count: r.count, amount: r.amount }));
  if (due) {
    const today = utcDay();
    const n = (range: object) => def.model.countDocuments({ $and: [$match, { [due]: range, status: { $nin: FINISHED } }] } as any);
    const [passed, in30, in90, later] = await Promise.all([n({ $lt: today }), n({ $gte: today, $lt: addDays(today, 30) }), n({ $gte: addDays(today, 30), $lt: addDays(today, 90) }), n({ $gte: addDays(today, 90) })]);
    out['due'] = { passed, in30, in90, later };
  }
  if (query['trend'] === 'true') {
    const field = def.dateField ?? 'createdAt';
    const now = new Date();
    const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 1));
    const rows = await def.model.aggregate([{ $match: { $and: [$match, { [field]: { $gte: from, $lte: now } }] } }, { $group: { _id: { $dateToString: { format: '%Y-%m', date: `$${field}` } }, count: { $sum: 1 }, amount } }] as any);
    out['trend'] = Array.from({ length: 6 }, (_, i) => { const month = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + i, 1)).toISOString().slice(0, 7); const r: any = rows.find((x: any) => x._id === month); return { month, count: r?.count ?? 0, amount: r?.amount ?? 0 }; });
  }
  return out;
}

/** Loads a document enforcing tenant and row-level access. */
export async function load(def: ResourceDefinition, actor: Actor, id: string): Promise<any> {
  if (!Types.ObjectId.isValid(id)) throw notFound(`${def.label} not found`);
  const doc = await def.model.findOne({ $and: [...(await scopeFilter(def, actor)), { _id: id }] } as any);
  if (!doc) throw notFound(`${def.label} not found`);
  return doc;
}

/** What the caller may do next with a record in its current state. */
export const transitionsFor = (def: ResourceDefinition, actor: Actor, doc: any) => (def.transitions ?? [])
  .filter((t) => t.from.includes(doc.status) && can(actor, `${subjectOf(def)}:${t.permission}`) && !(t.separationOfDuties && isOwnSubmission(doc, actor)))
  .map(({ name, label, to, noteRequired }) => ({ name, label, to, noteRequired: Boolean(noteRequired) }));

/** Records in the given states with what a decision needs, read in one query. */
export async function listInStates(def: ResourceDefinition, actor: Actor, states: string[], limit: number): Promise<any[]> {
  assertCan(actor, `${subjectOf(def)}:read`);
  const refs = ['project', def.titleField].filter((p) => def.populate?.includes(p));
  const fields = ['code', def.titleField, 'project', 'status', 'workflowLog', 'createdBy', 'updatedAt', def.sumField].filter(Boolean).join(' ');
  let q: any = def.model.find(await buildFilter(def, actor, { status: states.join(',') })).select(fields).sort(parseSort(def, actor, undefined)).limit(limit);
  for (const path of new Set(refs)) q = q.populate(path, REF_FIELDS);
  return (await q.lean()).map((i: any) => present(def, actor, i));
}

export async function get(def: ResourceDefinition, actor: Actor, id: string): Promise<any> {
  assertCan(actor, `${subjectOf(def)}:read`);
  const doc = await load(def, actor, id);
  // One call loads every reference side by side instead of one after the other.
  const paths = [...(def.populate ?? []), ...refPaths(def).filter((r) => r.nested).map((r) => `${r.path}.${r.nested}`)];
  if (paths.length) await doc.populate(paths.map((path) => ({ path, select: REF_FIELDS })));
  const out = present(def, actor, doc);
  out.availableTransitions = transitionsFor(def, actor, doc);
  out.canEdit = canEdit(def, doc) && can(actor, `${subjectOf(def)}:update`) && (def.methods ?? ['update']).includes('update');
  out.canDelete = canDelete(def, doc) && can(actor, `${subjectOf(def)}:delete`) && (def.methods ?? ['delete']).includes('delete');
  return out;
}

/** Names are offered to people who work with records that point to them: whoever raises a purchase must be able to pick a supplier. */
const isChoiceFor = (def: ResourceDefinition, actor: Actor): boolean => resources.some((other) =>
  ['read', 'create', 'update'].some((action) => can(actor, `${subjectOf(other)}:${action}`)) && refPaths(other).some((r) => r.ref === def.model.modelName));
const LOOKUP_FILTERS = ['search', 'project', 'site', 'status'];

/** Small option lists for form selectors. Names only, always tenant scoped. */
export async function lookup(def: ResourceDefinition, actor: Actor, query: Query) {
  if (actor.scope === 'client' && !def.clientFilter) throw forbidden();
  const { ids, ...rest } = query;
  if (!can(actor, `${subjectOf(def)}:read`)) {
    // Other filters would let people without read access test the content of a record.
    if (!isChoiceFor(def, actor) || Object.keys(rest).some((k) => !LOOKUP_FILTERS.includes(k))) throw forbidden();
  }
  const filter = await buildFilter(def, actor, rest);
  if (ids) filter['$and'].push({ _id: { $in: String(ids).split(',').filter((i) => Types.ObjectId.isValid(i)).map((i) => new Types.ObjectId(i)) } });
  const extra = def.key === 'materials' ? ' unit standardRate' : def.key === 'users' ? ' jobTitle' : '';
  const rows = await def.model.find(filter).select(`code ${def.titleField} project${extra}`).sort({ [def.titleField]: 1 }).limit(ids ? 100 : 30).lean();
  return rows.map((r: any) => ({ _id: r._id, label: r[def.titleField], code: r.code, project: r.project, unit: r.unit, rate: r.standardRate, hint: r.jobTitle }));
}

/* ---------- writing ---------- */

const canEdit = (def: ResourceDefinition, doc: any) => !def.editableIn || def.editableIn.includes(doc.status);
const canDelete = (def: ResourceDefinition, doc: any) => !(def.deletableIn ?? def.editableIn) || (def.deletableIn ?? def.editableIn)!.includes(doc.status);
const announce = (def: ResourceDefinition, actor: Actor, doc: any, action: string) =>
  afterCommit(() => emitChange(actor.companyId, def.key === 'projects' ? idOf(doc) : doc.project ? idOf(doc.project) : undefined, def.key, idOf(doc), action));

export async function create(def: ResourceDefinition, actor: Actor, body: Query): Promise<any> {
  assertCan(actor, `${subjectOf(def)}:create`);
  return inTransaction(async () => {
    const data = pickWritable(def, actor, body);
    await def.beforeCreate?.(data, actor);
    const doc = new def.model({ ...data, company: actor.companyId, createdBy: actor.userId, updatedBy: actor.userId });
    await assertReferences(def, doc, actor);
    await def.beforeSave?.(doc, actor, true);
    await doc.validate(); // before a number is consumed from the sequence
    if (def.codePrefix) doc.code = await nextCode(actor.companyId, def.codePrefix);
    await doc.save();
    await audit(actor, 'create', def.key, { _id: doc._id, label: labelOf(def, doc) });
    await def.afterSave?.(doc, actor, true);
    await announce(def, actor, doc, 'created');
    return present(def, actor, doc);
  });
}

export async function update(def: ResourceDefinition, actor: Actor, id: string, body: Query): Promise<any> {
  assertCan(actor, `${subjectOf(def)}:update`);
  return inTransaction(async () => {
    const doc = await load(def, actor, id);
    if (!canEdit(def, doc)) throw conflict(`${def.label} is ${humanize(doc.status).toLowerCase()} and can no longer be edited`);
    if (body['_updatedAt'] && new Date(String(body['_updatedAt'])).getTime() !== doc.updatedAt.getTime()) {
      throw conflict('Someone else changed this record while you were editing. Reload it and apply your changes again.');
    }
    const before = doc.toObject();
    doc.set(pickWritable(def, actor, body));
    doc.updatedBy = actor.userId;
    await assertReferences(def, doc, actor);
    await def.beforeSave?.(doc, actor, false);
    await doc.save();
    const changes = diff(before, doc.toObject());
    if (changes.length) {
      await audit(actor, 'update', def.key, { _id: doc._id, label: labelOf(def, doc) }, { changes });
      await def.afterSave?.(doc, actor, false);
      await announce(def, actor, doc, 'updated');
    }
    return present(def, actor, doc);
  });
}

export async function remove(def: ResourceDefinition, actor: Actor, id: string): Promise<void> {
  assertCan(actor, `${subjectOf(def)}:delete`);
  await inTransaction(async () => {
    const doc = await load(def, actor, id);
    if (!canDelete(def, doc)) throw conflict(`${def.label} is ${humanize(doc.status).toLowerCase()} and cannot be deleted`);
    await def.beforeDelete?.(doc, actor);
    await assertUnused(def, doc, actor);
    doc.isDeleted = true;
    doc.deletedAt = new Date();
    doc.updatedBy = actor.userId;
    await doc.save({ validateBeforeSave: false });
    await audit(actor, 'delete', def.key, { _id: doc._id, label: labelOf(def, doc) });
    await announce(def, actor, doc, 'deleted');
  });
}

/** Refuses to delete a record other live records still point to. */
async function assertUnused(def: ResourceDefinition, doc: any, actor: Actor): Promise<void> {
  const usage: string[] = [];
  for (const other of resources) {
    for (const r of refPaths(other)) {
      if (r.ref !== def.model.modelName) continue;
      const n = await other.model.countDocuments({ company: actor.companyId, isDeleted: false, [r.nested ? `${r.path}.${r.nested}` : r.path]: doc._id });
      if (n) usage.push(`${n} ${other.label.toLowerCase()}${n > 1 ? ' records' : ''}`);
    }
  }
  if (usage.length) throw conflict(`Cannot delete: still used by ${usage.slice(0, 4).join(', ')}`);
}

/* ---------- workflow ---------- */

/** The person who submitted (or created) a record cannot approve it, unless they administer the company. */
function isOwnSubmission(doc: any, actor: Actor): boolean {
  if (actor.permissions.includes('*')) return false;
  const lastSubmit = [...(doc.workflowLog ?? [])].reverse().find((l: any) => l.action === 'submit');
  return idOf(lastSubmit?.by ?? doc.createdBy) === actor.userId;
}

export async function transition(def: ResourceDefinition, actor: Actor, id: string, name: string, body: Query = {}): Promise<any> {
  const t = def.transitions?.find((x) => x.name === name);
  if (!t) throw notFound('Unknown action');
  assertCan(actor, `${subjectOf(def)}:${t.permission}`);
  const note = typeof body['note'] === 'string' ? body['note'].trim().slice(0, 1000) : '';
  if (t.noteRequired && !note) throw invalid([{ field: 'note', message: 'Add a reason' }]);
  return inTransaction(async () => {
    const doc = await load(def, actor, id);
    if (!t.from.includes(doc.status)) throw conflict(`Cannot ${t.label.toLowerCase()}: ${def.label.toLowerCase()} is ${humanize(doc.status).toLowerCase()}`);
    if (t.separationOfDuties && isOwnSubmission(doc, actor)) throw forbidden('You cannot approve your own submission');
    await def.beforeTransition?.(doc, t, actor, body);
    const from = doc.status;
    doc.status = t.to;
    doc.updatedBy = actor.userId;
    doc.workflowLog.push({ action: name, from, to: t.to, by: actor.userId, byName: actor.name, at: new Date(), note });
    await doc.save();
    await audit(actor, name, def.key, { _id: doc._id, label: labelOf(def, doc) }, { note, changes: [{ field: 'status', from, to: t.to }] });
    await def.afterTransition?.(doc, t, actor, body);
    await notifyTransition(def, doc, t, actor, note);
    await announce(def, actor, doc, 'updated');
    return present(def, actor, doc);
  });
}

async function notifyTransition(def: ResourceDefinition, doc: any, t: { name: string; to: string; requestsApproval?: boolean; separationOfDuties?: boolean }, actor: Actor, note: string) {
  const link = `/${def.key}/${idOf(doc)}`;
  if (t.requestsApproval) {
    const approvers = (await usersWithPermission(actor.companyId, `${subjectOf(def)}:approve`, doc.project)).filter((u) => u !== actor.userId);
    await notify({ companyId: actor.companyId, userIds: approvers, kind: 'approval', email: true, link, title: `Approval needed: ${labelOf(def, doc)}`, body: `${actor.name} submitted this ${def.label.toLowerCase()} for approval.` });
  } else if (idOf(doc.createdBy) !== actor.userId) {
    await notify({ companyId: actor.companyId, userIds: [idOf(doc.createdBy)], kind: 'info', email: Boolean(t.separationOfDuties), link, title: `${labelOf(def, doc)} is now ${humanize(t.to).toLowerCase()}`, body: note || `Updated by ${actor.name}.` });
  }
}
