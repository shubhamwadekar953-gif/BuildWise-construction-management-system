import type { RequestHandler } from 'express';
import { isSuperset } from '../constants/permissions';
import { resourceByKey, resources } from '../resources/registry';
import { Attendance, Employee, Labour, Notification, Role, ScheduleActivity, Site } from '../models';
import { assertCan, assertProjectAccess, can, subjectOf } from '../services/access.service';
import * as analytics from '../services/analytics.service';
import { clock, markMuster } from '../services/attendance.service';
import { audit } from '../services/audit.service';
import * as chat from '../services/communication.service';
import { databaseReady, inTransaction } from '../config/database';
import { parseFormat, sendReport } from '../services/export.service';
import * as files from '../services/file.service';
import { receiveOrder } from '../services/inventory.service';
import { get, labelOf, list, load, lookup } from '../services/resource.service';
import { criticalPath } from '../services/schedule.service';
import { emitChange } from '../sockets/hub';
import { badRequest, notFound } from '../utils/errors';
import { asyncHandler, idOf, utcDay } from '../utils/helpers';

const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);
const dateParam = (v: unknown): Date | undefined => {
  if (!str(v)) return undefined;
  const d = new Date(String(v));
  if (Number.isNaN(d.getTime())) throw badRequest('Invalid date');
  return d;
};
const PENDING = ['pending_approval', 'submitted', 'under_review'];
const SEARCHABLE = ['projects', 'tasks', 'clients', 'suppliers', 'contractors', 'materials', 'invoices', 'purchases', 'documents', 'drawings', 'employees', 'equipment'];

export const operations = {
  dashboard: asyncHandler(async (req, res) => res.json(await analytics.dashboard(req.actor))),
  lookup: asyncHandler(async (req, res) => {
    if (req.params['resource'] === 'roles') {
      assertCan(req.actor, 'users:read');
      const roles: any[] = await Role.find({ company: req.actor.companyId } as any).select('name permissions key').sort({ name: 1 }).lean();
      const term = (str(req.query['search']) ?? '').toLowerCase();
      const ids = str(req.query['ids'])?.split(',');
      // Only roles the caller may hand out; existing assignments still resolve by id.
      res.json(roles.filter((r) => (ids ? ids.includes(idOf(r)) : r.name.toLowerCase().includes(term) && isSuperset(req.actor.permissions, r.permissions) && (r.key !== 'super_admin' || req.actor.isSuperAdmin))).map((r) => ({ _id: r._id, label: r.name })));
      return;
    }
    res.json(await lookup(resourceByKey(req.params['resource']!), req.actor, req.query));
  }),

  search: asyncHandler(async (req, res) => {
    const q = str(req.query['q'])?.trim();
    if (!q || q.length < 2) { res.json([]); return; }
    const defs = SEARCHABLE.map(resourceByKey).filter((d) => can(req.actor, `${subjectOf(d)}:read`) && (req.actor.scope !== 'client' || d.clientFilter));
    const groups = await Promise.all(defs.map(async (def) => (await list(def, req.actor, { search: q, pageSize: 4 })).items.map((i) => ({ resource: def.key, type: def.label, id: i._id, label: labelOf(def, i), status: i.status }))));
    res.json(groups.flat());
  }),

  approvals: asyncHandler(async (req, res) => {
    const groups = await Promise.all(resources
      .filter((d) => d.transitions?.some((t) => t.permission === 'approve' && t.from.some((f) => PENDING.includes(f))) && can(req.actor, `${subjectOf(d)}:approve`))
      .map(async (def) => {
        const states = [...new Set(def.transitions!.filter((t) => t.permission === 'approve').flatMap((t) => t.from).filter((f) => PENDING.includes(f)))];
        const { items } = await list(def, req.actor, { status: states.join(','), pageSize: 50 });
        const detailed = await Promise.all(items.map((i) => get(def, req.actor, idOf(i))));
        return detailed.filter((i) => i.availableTransitions.length).map((i) => ({
          resource: def.key, type: def.label, id: i._id, label: labelOf(def, i), project: i.project?.name, amount: def.sumField ? i[def.sumField] : null, status: i.status,
          submittedAt: i.workflowLog?.at(-1)?.at ?? i.updatedAt, submittedBy: i.workflowLog?.at(-1)?.byName, transitions: i.availableTransitions,
        }));
      }));
    res.json(groups.flat().sort((a, b) => new Date(a.submittedAt).getTime() - new Date(b.submittedAt).getTime()));
  }),

  /* Purchasing */
  receive: asyncHandler(async (req, res) => {
    const def = resourceByKey('purchases');
    assertCan(req.actor, 'inventory:create');
    const po = await inTransaction(async () => {
      const doc = await load(def, req.actor, req.params['id']!);
      const from = doc.status;
      await receiveOrder(doc, req.actor, req.body.items, req.body.reference);
      doc.updatedBy = req.actor.userId;
      doc.workflowLog.push({ action: 'receive', from, to: doc.status, by: req.actor.userId, byName: req.actor.name, at: new Date(), note: req.body.reference });
      await doc.save();
      await audit(req.actor, 'receive', def.key, { _id: doc._id, label: labelOf(def, doc) }, { note: `${req.body.items.length} line(s) received` });
      return doc;
    });
    emitChange(req.actor.companyId, idOf(po.project), 'purchases', idOf(po), 'updated');
    emitChange(req.actor.companyId, idOf(po.project), 'inventory', idOf(po), 'updated');
    res.json(po);
  }),

  /* Attendance */
  musterSheet: asyncHandler(async (req, res) => {
    const site: any = await load(resourceByKey('sites'), req.actor, str(req.query['site']) ?? '');
    const date = utcDay(dateParam(req.query['date']) ?? new Date());
    const base = { company: req.actor.companyId, isDeleted: false, status: 'active' };
    const [labour, employees, marked]: any[][] = await Promise.all([
      Labour.find({ ...base, site: site._id } as any).select('code name trade dailyWage').sort({ name: 1 }).lean(),
      Employee.find({ ...base, project: site.project } as any).select('code name designation').sort({ name: 1 }).lean(),
      Attendance.find({ company: req.actor.companyId, isDeleted: false, date } as any).lean(),
    ]);
    const row = (type: 'labour' | 'employee') => (p: any) => {
      const m = marked.find((x) => idOf(x[type]) === idOf(p));
      return { type, id: idOf(p), code: p.code, name: p.name, role: p.trade ?? p.designation, dailyWage: p.dailyWage ?? null, status: m?.status ?? null, overtimeHours: m?.overtimeHours ?? 0, checkIn: m?.checkIn ?? null, elsewhere: Boolean(m && idOf(m.site) !== idOf(site)) };
    };
    res.json({ site: { _id: site._id, name: site.name }, date, people: [...labour.map(row('labour')), ...employees.map(row('employee'))] });
  }),
  saveMuster: asyncHandler(async (req, res) => {
    const out = await markMuster(req.actor, req.body);
    const site: any = await Site.findById(req.body.site).select('project').lean();
    emitChange(req.actor.companyId, idOf(site?.project), 'attendance', req.body.site, 'updated');
    res.json(out);
  }),
  clock: asyncHandler(async (req, res) => res.json(await clock(req.actor, req.body))),
  clockState: asyncHandler(async (req, res) => {
    const employee: any = await Employee.findOne({ company: req.actor.companyId, user: req.actor.userId, isDeleted: false } as any).select('name').lean();
    const today = employee ? await Attendance.findOne({ company: req.actor.companyId, employee: employee._id, date: utcDay(dateParam(req.query['date']) ?? new Date()), isDeleted: false } as any).populate('site', 'name').lean() : null;
    res.json({ linked: Boolean(employee), today });
  }),

  /* Planning */
  gantt: asyncHandler(async (req, res) => {
    const project = str(req.query['project']);
    if (!project) throw badRequest('Choose a project');
    await assertProjectAccess(req.actor, project);
    const rows: any[] = await ScheduleActivity.find({ company: req.actor.companyId, project, isDeleted: false } as any).populate('assignee', 'name').sort({ startDate: 1, wbs: 1 }).lean();
    const cpm = criticalPath(rows.map((r) => ({ id: idOf(r), start: r.startDate, end: r.endDate, dependencies: r.dependencies.map(idOf) })));
    res.json(rows.map((r) => ({ ...r, ...cpm.get(idOf(r)) })));
  }),
  financials: asyncHandler(async (req, res) => {
    const [cost] = await analytics.projectCosts(req.actor, req.params['id']!);
    if (!cost) throw notFound('Project not found');
    res.json({ ...cost, cashflow: can(req.actor, 'payments:read') ? await analytics.cashflow(req.actor, 6, req.params['id']!) : null });
  }),

  /* Reports and insights */
  reportCatalogue: asyncHandler(async (req, res) => res.json(Object.entries(analytics.REPORTS).filter(([, r]) => can(req.actor, r.permission)).map(([key, r]) => ({ key, title: r.title, description: r.description })))),
  report: asyncHandler(async (req, res) => {
    const key = req.params['key']!;
    const def = Object.hasOwn(analytics.REPORTS, key) ? analytics.REPORTS[key]! : null;
    if (!def) throw notFound('Report not found');
    assertCan(req.actor, def.permission);
    const to = dateParam(req.query['to']);
    to?.setUTCHours(23, 59, 59, 999);
    const report = { title: def.title, ...(await def.run(req.actor, { project: str(req.query['project']), from: dateParam(req.query['from']), to })) };
    if (req.query['format']) await sendReport(res, req.actor, report, parseFormat(req.query['format']));
    else res.json({ key, ...report });
  }),
  insights: asyncHandler(async (req, res) => {
    const a = req.actor;
    const [delays, materials, equipment, suppliers] = await Promise.all([
      analytics.delayInsights(a), can(a, 'inventory:read') ? analytics.materialForecast(a) : null, can(a, 'equipment:read') ? analytics.maintenanceForecast(a) : null, can(a, 'purchases:read') ? analytics.supplierPerformance(a) : null,
    ]);
    res.json({ delays, materials, equipment, suppliers });
  }),
  estimate: asyncHandler(async (req, res) => { assertCan(req.actor, 'budgets:read'); res.json(await analytics.estimateCost(req.actor, req.body)); }),

  /* Files */
  upload: asyncHandler(async (req, res) => res.status(201).json(await files.saveUpload(req.actor, req.file))),
  download: asyncHandler(async (req, res) => {
    const { file, stream } = await files.openFile(req.actor, req.params['id']!);
    res.setHeader('Content-Type', file.mime);
    res.setHeader('Content-Length', String(file.size));
    // Always a download with sniffing disabled: uploaded content never renders on the API origin.
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`);
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  }),
  removeFile: asyncHandler(async (req, res) => { await files.removeAttachment(req.actor, req.params['id']!); res.status(204).end(); }),

  /* Notifications */
  notifications: asyncHandler(async (req, res) => {
    const page = Math.max(1, Number(req.query['page']) || 1);
    const pageSize = Math.min(50, Math.max(1, Number(req.query['pageSize']) || 20));
    const filter: any = { user: req.actor.userId, ...(req.query['unread'] === 'true' ? { readAt: null } : {}) };
    const [items, total, unread] = await Promise.all([Notification.find(filter).sort({ createdAt: -1 }).skip((page - 1) * pageSize).limit(pageSize).lean(), Notification.countDocuments(filter), Notification.countDocuments({ user: req.actor.userId, readAt: null } as any)]);
    res.json({ items, total, page, pageSize, unread });
  }),
  readNotification: asyncHandler(async (req, res) => { await Notification.updateOne({ _id: req.params['id'], user: req.actor.userId } as any, { readAt: new Date() }); res.status(204).end(); }),
  readAllNotifications: asyncHandler(async (req, res) => { await Notification.updateMany({ user: req.actor.userId, readAt: null } as any, { readAt: new Date() }); res.status(204).end(); }),

  /* Messaging */
  channels: asyncHandler(async (req, res) => res.json(await chat.listChannels(req.actor))),
  contacts: asyncHandler(async (req, res) => res.json(await chat.contacts(req.actor))),
  createChannel: asyncHandler(async (req, res) => res.status(201).json(await chat.createChannel(req.actor, req.body))),
  messages: asyncHandler(async (req, res) => res.json(await chat.listMessages(req.actor, req.params['id']!, str(req.query['before'])))),
  sendMessage: asyncHandler(async (req, res) => res.status(201).json(await chat.sendMessage(req.actor, req.params['id']!, req.body.body))),
  readChannel: asyncHandler(async (req, res) => { await chat.markRead(req.actor, req.params['id']!); res.status(204).end(); }),

  /** The process answers. Failing means "restart me", so the database is not consulted. */
  live: ((_req, res) => { res.json({ status: 'ok' }); }) as RequestHandler,
  /** Requests can be served. Failing means "send no traffic". */
  ready: asyncHandler(async (_req, res) => { const ok = await databaseReady(); res.status(ok ? 200 : 503).json({ status: ok ? 'ok' : 'unavailable', database: ok ? 'ok' : 'unavailable' }); }),
};
