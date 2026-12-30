import { PERMISSION_GROUPS, isSuperset } from '../constants/permissions';
import type { Actor } from '../interfaces';
import { AuditLog, Company, Role, User } from '../models';
import { audit, diff } from '../services/audit.service';
import { createCompany } from '../services/company.service';
import { badRequest, conflict, forbidden, notFound } from '../utils/errors';
import { asyncHandler, escapeRegex, oid } from '../utils/helpers';
import { ALL_PERMISSIONS } from '../constants/permissions';

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
function assertGrantable(actor: Actor, permissions: string[]): void {
  const known = new Set([...ALL_PERMISSIONS, '*', ...PERMISSION_GROUPS.flatMap((g) => g.subjects.map((s) => `${s.key}:*`))]);
  if (permissions.some((p) => !known.has(p))) throw badRequest('Unknown permission');
  if (!isSuperset(actor.permissions, permissions)) throw forbidden('You cannot grant permissions you do not have');
}

export const roleController = {
  catalogue: asyncHandler(async (_req, res) => res.json(PERMISSION_GROUPS)),
  list: asyncHandler(async (req, res) => {
    const roles: any[] = await Role.find({ company: req.actor.companyId, ...(req.actor.isSuperAdmin ? {} : { key: { $ne: 'super_admin' } }) } as any).sort({ createdAt: 1 }).lean();
    const counts = await User.aggregate([{ $match: { company: oid(req.actor.companyId), isDeleted: false } }, { $group: { _id: '$role', n: { $sum: 1 } } }]);
    res.json(roles.map((r) => ({ ...r, users: counts.find((c: any) => String(c._id) === String(r._id))?.n ?? 0 })));
  }),
  create: asyncHandler(async (req, res) => {
    assertGrantable(req.actor, req.body.permissions);
    const key = slug(req.body.name);
    if (!key || key === 'super_admin') throw badRequest('Choose another name');
    const role: any = await Role.create({ ...req.body, key, company: req.actor.companyId } as any);
    await audit(req.actor, 'create', 'roles', { _id: role._id, label: role.name });
    res.status(201).json(role);
  }),
  update: asyncHandler(async (req, res) => {
    const role = await Role.findOne({ _id: req.params['id'], company: req.actor.companyId } as any);
    if (!role) throw notFound('Role not found');
    if (role.permissions.includes('*')) throw conflict('Administrator roles always have full access and cannot be edited');
    assertGrantable(req.actor, role.permissions);
    assertGrantable(req.actor, req.body.permissions);
    const before = role.toObject();
    role.set(req.body);
    await role.save();
    await audit(req.actor, 'update', 'roles', { _id: role._id, label: role.name }, { changes: diff(before, role.toObject()) });
    res.json(role);
  }),
  remove: asyncHandler(async (req, res) => {
    const role = await Role.findOne({ _id: req.params['id'], company: req.actor.companyId } as any);
    if (!role) throw notFound('Role not found');
    if (role.isSystem) throw conflict('Built-in roles cannot be deleted');
    if (await User.exists({ role: role._id, isDeleted: false } as any)) throw conflict('Move the users of this role to another role first');
    await role.deleteOne();
    await audit(req.actor, 'delete', 'roles', { _id: role._id, label: role.name });
    res.status(204).end();
  }),
};

const COMPANY_FIELDS = ['name', 'legalName', 'registrationNo', 'taxId', 'email', 'phone', 'website', 'address', 'city', 'state', 'postalCode', 'currency'];
const SETTING_FIELDS = ['defaultTaxRate', 'invoiceTermsDays', 'reminderLeadDays', 'geofenceRadiusM', 'expenseAutoApproveBelow', 'lowStockAlerts', 'emailNotifications'];

export const companyController = {
  mine: asyncHandler(async (req, res) => res.json(await Company.findById(req.actor.companyId).lean())),
  updateMine: asyncHandler(async (req, res) => {
    const company = await Company.findById(req.actor.companyId);
    const before = company.toObject();
    for (const f of COMPANY_FIELDS) if (f in req.body) company.set(f, req.body[f] === '' ? undefined : req.body[f]);
    for (const f of SETTING_FIELDS) if (req.body.settings && f in req.body.settings) company.set(`settings.${f}`, req.body.settings[f]);
    await company.save();
    await audit(req.actor, 'update', 'settings', { _id: company._id, label: company.name }, { changes: diff(before, company.toObject()) });
    res.json(company);
  }),
  /* Platform operators only */
  guard: asyncHandler(async (req, _res, next) => { if (!req.actor.isSuperAdmin) throw forbidden(); next(); }),
  list: asyncHandler(async (_req, res) => {
    const [companies, users] = await Promise.all([Company.find().sort({ name: 1 }).lean() as Promise<any[]>, User.aggregate([{ $match: { isDeleted: false } }, { $group: { _id: '$company', n: { $sum: 1 } } }])]);
    res.json(companies.map((c) => ({ ...c, users: users.find((u: any) => String(u._id) === String(c._id))?.n ?? 0 })));
  }),
  create: asyncHandler(async (req, res) => {
    const c = await createCompany(req.body);
    await audit(req.actor, 'create', 'companies', { _id: c._id, label: c.name });
    res.status(201).json(c);
  }),
  setStatus: asyncHandler(async (req, res) => {
    const status = req.body?.status;
    if (!['active', 'suspended'].includes(status)) throw badRequest('Status must be active or suspended');
    if (req.params['id'] === req.actor.homeCompanyId && status === 'suspended') throw conflict('You cannot suspend your own company');
    const c = await Company.findByIdAndUpdate(req.params['id'], { status }, { returnDocument: 'after' });
    if (!c) throw notFound('Company not found');
    await audit(req.actor, status === 'active' ? 'activate' : 'suspend', 'companies', { _id: c._id, label: c.name });
    res.json(c);
  }),
};

export const auditController = asyncHandler(async (req, res) => {
  const q = req.query as Record<string, string>;
  const page = Math.max(1, Number(q['page']) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(q['pageSize']) || 25));
  const filter: any = { company: req.actor.companyId };
  if (q['resource']) filter.resource = String(q['resource']);
  if (q['action']) filter.action = String(q['action']);
  if (q['user']) filter.user = String(q['user']);
  if (q['search']) { const rx = new RegExp(escapeRegex(String(q['search']).slice(0, 100)), 'i'); filter.$or = [{ label: rx }, { userName: rx }, { note: rx }]; }
  if (q['from'] || q['to']) filter.createdAt = { ...(q['from'] ? { $gte: new Date(String(q['from'])) } : {}), ...(q['to'] ? { $lte: new Date(`${String(q['to']).slice(0, 10)}T23:59:59.999Z`) } : {}) };
  const [items, total] = await Promise.all([AuditLog.find(filter).sort({ createdAt: -1 }).skip((page - 1) * pageSize).limit(pageSize).lean(), AuditLog.countDocuments(filter)]);
  res.json({ items, total, page, pageSize });
});
