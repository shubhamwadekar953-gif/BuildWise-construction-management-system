import { Types } from 'mongoose';
import type { Actor } from '../interfaces';
import {
  Attendance, AuditLog, Budget, CalendarEvent, Client, Complaint, Contractor, DailyReport, Employee, Equipment, Expense, Invoice, Maintenance, Material, Notification, Payment, Project, ProjectDocument, ProjectPhoto,
  PurchaseOrder, QualityInspection, SafetyIncident, StockItem, StockMovement, Supplier, Task, WorkOrder,
} from '../models';
import { addDays, DAY, daysBetween, idOf, oid, round2, utcDay } from '../utils/helpers';
import { can, projectMatch, visibleProjectIds } from './access.service';
import { approvalQueue } from './approval.service';

type Match = Record<string, any>;
/** Every task state except "done". Naming them lets the database use its index, which "not done" cannot. */
const OPEN_TASKS = ['todo', 'in_progress', 'review', 'blocked'];
const LIVE_PO = ['approved', 'ordered', 'partially_received', 'received'];
const LIVE_WO = ['approved', 'in_progress', 'completed'];
const BILLED = ['issued', 'partially_paid', 'paid'];
const base = (actor: Actor): Match => ({ company: oid(actor.companyId), isDeleted: false });
const total = async (Model: any, $match: Match, field: string): Promise<number> => round2((await Model.aggregate([{ $match }, { $group: { _id: null, v: { $sum: `$${field}` } } }]))[0]?.v ?? 0);
const countBy = async (Model: any, $match: Match, field = 'status'): Promise<Record<string, number>> =>
  Object.fromEntries((await Model.aggregate([{ $match }, { $group: { _id: `$${field}`, n: { $sum: 1 } } }])).map((r: any) => [r._id ?? 'none', r.n]));

/* ---------- project costs ---------- */

export interface ProjectCost { project: string; code: string; name: string; type: string; coverPhoto: string | null; status: string; progress: number; contractValue: number; budget: number; actual: number; committed: number; variance: number; utilisation: number; byCategory: Record<string, { budget: number; actual: number }> }

/**
 * actual    = approved expenses + issued vendor invoices (tax inclusive)
 * committed = approved purchase and work orders not yet invoiced
 */
export async function projectCosts(actor: Actor, projectId?: string): Promise<ProjectCost[]> {
  const pm = await projectMatch(actor, projectId);
  const match = { ...base(actor), ...pm };
  const projects: any[] = await Project.find({ ...base(actor), ...(pm['project'] ? { _id: pm['project'] } : {}) } as any).select('code name type status progress contractValue coverPhoto').sort({ code: 1 }).lean();
  const by = (Model: any, m: Match, id: any, field = 'total') => Model.aggregate([{ $match: { ...match, ...m } }, { $group: { _id: id, v: { $sum: `$${field}` } } }]);
  const cat = { p: '$project', c: '$category' };
  const [budgets, expenses, bills, pos, wos] = await Promise.all([
    Budget.find({ ...match, status: 'approved' } as any).select('project total lines contingencyPercent').lean() as Promise<any[]>,
    by(Expense, { status: 'approved' }, cat),
    // "ordered" is the part of the bills that belongs to a purchase or work order.
    Invoice.aggregate([{ $match: { ...match, type: 'payable', status: { $in: BILLED } } }, { $group: { _id: cat, v: { $sum: '$total' }, ordered: { $sum: { $cond: [{ $or: [{ $gt: ['$purchaseOrder', null] }, { $gt: ['$workOrder', null] }] }, '$total', 0] } } } }]),
    by(PurchaseOrder, { status: { $in: LIVE_PO } }, '$project'), by(WorkOrder, { status: { $in: LIVE_WO } }, '$project'),
  ]);
  // Looked up by project below; scanning every row for every project does not scale.
  const totals = (rows: any[]) => new Map<string, number>(rows.map((r) => [idOf(r._id), r.v]));
  const [ordered, contracted, billed] = [totals(pos), totals(wos), new Map<string, number>()];
  for (const r of bills) billed.set(idOf(r._id.p), (billed.get(idOf(r._id.p)) ?? 0) + r.ordered);
  const at = (rows: Map<string, number>, id: string): number => rows.get(id) ?? 0;
  const budgetOf = new Map<string, any>();
  for (const b of budgets) if (!budgetOf.has(idOf(b.project))) budgetOf.set(idOf(b.project), b);
  const spentOn = new Map<string, any[]>();
  for (const r of [...expenses, ...bills]) { const k = idOf(r._id.p); const l = spentOn.get(k); if (l) l.push(r); else spentOn.set(k, [r]); }
  return projects.map((p) => {
    const id = idOf(p);
    const byCategory: ProjectCost['byCategory'] = {};
    const slot = (c: string) => (byCategory[c] ??= { budget: 0, actual: 0 });
    const budget = budgetOf.get(id);
    for (const l of budget?.lines ?? []) slot(l.category).budget += l.amount;
    let actual = 0;
    for (const r of spentOn.get(id) ?? []) { slot(r._id.c ?? 'other').actual += r.v; actual += r.v; }
    const b = budget?.total ?? 0;
    return {
      project: id, code: p.code, name: p.name, type: p.type, coverPhoto: p.coverPhoto ? idOf(p.coverPhoto) : null, status: p.status, progress: p.progress ?? 0, contractValue: p.contractValue ?? 0, budget: b, actual: round2(actual),
      committed: round2(Math.max(0, at(ordered, id) + at(contracted, id) - at(billed, id))), variance: round2(b - actual), utilisation: b ? round2((actual / b) * 100) : 0, byCategory,
    };
  });
}

/** Money in and out per month, based on completed payments and approved direct expenses. */
export async function cashflow(actor: Actor, months = 12, projectId?: string) {
  const now = new Date();
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - months + 1, 1));
  const match = { ...base(actor), ...(await projectMatch(actor, projectId)), date: { $gte: from } };
  const month = { $dateToString: { format: '%Y-%m', date: '$date' } };
  const [pay, exp] = await Promise.all([
    Payment.aggregate([{ $match: { ...match, status: 'completed' } }, { $group: { _id: { m: month, d: '$direction' }, v: { $sum: '$amount' } } }]),
    Expense.aggregate([{ $match: { ...match, status: 'approved' } }, { $group: { _id: month, v: { $sum: '$total' } } }]),
  ]);
  return Array.from({ length: months }, (_, i) => {
    const m = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + i, 1)).toISOString().slice(0, 7);
    const p = (d: string) => pay.find((r: any) => r._id.m === m && r._id.d === d)?.v ?? 0;
    const income = round2(p('received'));
    const outflow = round2(p('paid') + (exp.find((r: any) => r._id === m)?.v ?? 0));
    return { month: m, income, outflow, net: round2(income - outflow) };
  });
}

/* ---------- predictive insights (transparent statistics, no external service) ---------- */

export function delayRisk(p: { startDate: Date; endDate: Date; progress: number; status: string }, overdueTasks: number, openTasks: number, cost: { budget: number; actual: number }, now = new Date()) {
  const duration = Math.max(1, daysBetween(p.startDate, p.endDate));
  const elapsed = Math.max(0, daysBetween(p.startDate, now));
  const planned = Math.min(100, (elapsed / duration) * 100);
  const spi = planned > 0 ? p.progress / planned : 1;
  const cpi = cost.budget > 0 && cost.actual > 0 ? (cost.budget * (p.progress / 100)) / cost.actual : null;
  // Extrapolating from almost no progress produces absurd dates, so wait for a meaningful sample.
  const forecastEnd = p.progress >= 5 && elapsed >= 7 ? addDays(p.startDate, Math.max(elapsed, Math.round((elapsed / p.progress) * 100))) : null;
  const delayDays = forecastEnd ? Math.max(0, daysBetween(p.endDate, forecastEnd)) : Math.max(0, elapsed - duration);
  const overdueShare = openTasks ? overdueTasks / openTasks : 0;
  let score = Math.min(60, Math.max(0, 1 - spi) * 120) + overdueShare * 25 + (cpi !== null ? Math.min(15, Math.max(0, 1 - cpi) * 30) : 0);
  if (elapsed > duration && p.progress < 100) score = Math.max(score, 75);
  const factors: string[] = [];
  if (spi < 0.95) factors.push(`Progress is ${Math.round(p.progress)}% against ${Math.round(planned)}% planned`);
  if (overdueTasks) factors.push(`${overdueTasks} of ${openTasks} open tasks are overdue`);
  if (cpi !== null && cpi < 0.95) factors.push(`Cost efficiency is ${cpi.toFixed(2)} (below 1.00 means over-spending)`);
  if (elapsed > duration && p.progress < 100) factors.push('The planned end date has passed');
  return { score: Math.round(Math.min(100, score)), level: score >= 60 ? 'high' : score >= 30 ? 'medium' : 'low', spi: round2(spi), cpi: cpi === null ? null : round2(cpi), planned: Math.round(planned), forecastEnd, delayDays, factors };
}

/** `known` saves a second calculation when the caller already has the project costs. */
export async function delayInsights(actor: Actor, known?: Promise<ProjectCost[]>) {
  const ids = await visibleProjectIds(actor);
  const projects: any[] = await Project.find({ ...base(actor), status: 'active', ...(ids ? { _id: { $in: ids } } : {}) } as any).select('code name startDate endDate progress status').lean();
  const active = new Set(projects.map((p) => idOf(p)));
  const [costs, tasks] = await Promise.all([can(actor, 'budgets:read') ? known ?? projectCosts(actor) : [], Task.aggregate([
    { $match: { ...base(actor), project: { $in: projects.map((p) => p._id) }, status: { $in: OPEN_TASKS } } },
    { $group: { _id: '$project', open: { $sum: 1 }, overdue: { $sum: { $cond: [{ $and: [{ $ne: [{ $type: '$dueDate' }, 'missing'] }, { $lt: ['$dueDate', utcDay()] }] }, 1, 0] } } } },
  ])]);
  const [taskOf, costOf] = [new Map<string, any>(tasks.map((x: any) => [idOf(x._id), x])), new Map(costs.filter((c) => active.has(c.project)).map((c) => [c.project, c]))];
  return projects.map((p) => {
    const t = taskOf.get(idOf(p)) ?? { open: 0, overdue: 0 };
    return { project: idOf(p), code: p.code, name: p.name, progress: p.progress, endDate: p.endDate, ...delayRisk(p, t.overdue, t.open, costOf.get(idOf(p)) ?? { budget: 0, actual: 0 }) };
  }).sort((a, b) => b.score - a.score || String(a.code).localeCompare(String(b.code)));
}

const FORECAST_WINDOW = 60;
/** Days of cover per site from the last 60 days of consumption, compared with supplier lead time. */
export async function materialForecast(actor: Actor) {
  const match = { ...base(actor), ...(await projectMatch(actor)) };
  const [usage, stock] = await Promise.all([
    StockMovement.aggregate([
      { $match: { ...match, type: 'consumption', date: { $gte: addDays(new Date(), -FORECAST_WINDOW) } } },
      { $group: { _id: { m: '$material', s: '$site' }, qty: { $sum: '$quantity' }, first: { $min: '$date' }, n: { $sum: 1 } } },
    ]),
    StockItem.find(match as any).populate('material', 'name code unit reorderLevel reorderQty leadTimeDays').populate('site', 'name').lean() as Promise<any[]>,
  ]);
  return stock.filter((s) => s.material && s.site).map((s) => {
    const u = usage.find((x: any) => idOf(x._id.m) === idOf(s.material) && idOf(x._id.s) === idOf(s.site));
    const span = u ? Math.max(14, daysBetween(u.first, new Date())) : 0;
    const dailyUse = u ? round2(u.qty / span) : 0;
    const daysLeft = dailyUse > 0 ? Math.floor(s.quantity / dailyUse) : null;
    const lead = s.material.leadTimeDays ?? 7;
    const reorder = (daysLeft !== null && daysLeft <= lead + 3) || (s.material.reorderLevel > 0 && s.quantity <= s.material.reorderLevel);
    return {
      materialId: idOf(s.material), siteId: idOf(s.site), project: idOf(s.project), material: s.material.name, site: s.site.name, unit: s.material.unit, quantity: s.quantity, reorderLevel: s.material.reorderLevel, dailyUse, daysLeft, leadTimeDays: lead,
      runsOutOn: daysLeft !== null ? addDays(utcDay(), daysLeft) : null, demand30: round2(dailyUse * 30), reorder,
      suggestedQty: reorder ? Math.ceil(Math.max(s.material.reorderQty ?? 0, dailyUse * (30 + lead) - s.quantity)) : 0, samples: u?.n ?? 0,
    };
  }).sort((a, b) => Number(b.reorder) - Number(a.reorder) || (a.daysLeft ?? 9999) - (b.daysLeft ?? 9999));
}

export async function maintenanceForecast(actor: Actor) {
  const match = { ...base(actor), ...(actor.scope === 'all' ? {} : { project: { $in: [...((await visibleProjectIds(actor)) ?? []), null] } }) };
  const machines: any[] = await Equipment.find({ ...match, status: { $ne: 'retired' } } as any).select('code name status nextServiceDate lastServiceDate').lean();
  const breakdowns = await Maintenance.aggregate([
    { $match: { ...base(actor), equipment: { $in: machines.map((m) => m._id) }, type: 'breakdown', status: { $ne: 'cancelled' } } },
    { $group: { _id: '$equipment', n: { $sum: 1 }, first: { $min: '$scheduledDate' }, last: { $max: '$scheduledDate' }, cost: { $sum: '$cost' } } },
  ]);
  return machines.map((m) => {
    const b = breakdowns.find((x: any) => idOf(x._id) === idOf(m));
    // Mean time between failures needs at least two failures.
    const mtbf = b && b.n >= 2 ? Math.max(1, Math.round(daysBetween(b.first, b.last) / (b.n - 1))) : null;
    const failureBy = mtbf ? addDays(b.last, mtbf) : null;
    const due = [m.nextServiceDate, failureBy].filter(Boolean).sort((x: Date, y: Date) => x.getTime() - y.getTime())[0] ?? null;
    return { equipment: idOf(m), code: m.code, name: m.name, status: m.status, nextServiceDate: m.nextServiceDate ?? null, breakdowns: b?.n ?? 0, breakdownCost: round2(b?.cost ?? 0), mtbfDays: mtbf, attentionBy: due, daysToAttention: due ? daysBetween(new Date(), due) : null };
  }).sort((a, b) => (a.daysToAttention ?? 9999) - (b.daysToAttention ?? 9999));
}

export async function supplierPerformance(actor: Actor) {
  const rows = await PurchaseOrder.aggregate([
    { $match: { ...base(actor), ...(await projectMatch(actor)), status: { $in: ['ordered', 'partially_received', 'received'] } } },
    { $group: {
      _id: '$supplier', orders: { $sum: 1 }, spend: { $sum: '$total' }, received: { $sum: { $cond: [{ $eq: ['$status', 'received'] }, 1, 0] } },
      onTime: { $sum: { $cond: [{ $and: [{ $eq: ['$status', 'received'] }, { $lte: ['$receivedDate', { $add: ['$expectedDate', DAY] }] }] }, 1, 0] } },
      late: { $sum: { $cond: [{ $and: [{ $ne: ['$status', 'received'] }, { $lt: ['$expectedDate', utcDay()] }] }, 1, 0] } },
    } },
    { $lookup: { from: Supplier.collection.name, localField: '_id', foreignField: '_id', as: 's' } }, { $unwind: '$s' },
  ]);
  return rows.map((r: any) => {
    const judged = r.received + r.late;
    return { supplier: idOf(r._id), code: r.s.code, name: r.s.name, orders: r.orders, spend: round2(r.spend), received: r.received, overdue: r.late, onTimePercent: judged ? Math.round((r.onTime / judged) * 100) : null };
  }).sort((a, b) => b.spend - a.spend);
}

/** An estimate must not suggest precision it does not have. */
const thousands = (n: number) => Math.round(n / 1000) * 1000;

/** Parametric estimate from this company's own completed projects of the same type. */
export async function estimateCost(actor: Actor, input: { type: string; builtUpArea: number; contingencyPercent: number }) {
  const done: any[] = await Project.find({ ...base(actor), type: input.type, status: 'completed', builtUpArea: { $gt: 0 } } as any).select('builtUpArea name').lean();
  const costs = await projectCosts(actor);
  const samples = done.map((p) => ({ name: p.name, rate: (costs.find((c) => c.project === idOf(p))?.actual ?? 0) / p.builtUpArea })).filter((s) => s.rate > 0);
  if (!samples.length) return { available: false as const, samples: 0, message: `No completed ${input.type} project with recorded costs and built-up area yet. The estimate uses your own history, so it becomes available after the first one.` };
  const rates = samples.map((s) => s.rate);
  const avg = rates.reduce((a, b) => a + b, 0) / rates.length;
  const factor = input.builtUpArea * (1 + input.contingencyPercent / 100);
  return { available: true as const, samples: samples.length, basis: samples.map((s) => ({ name: s.name, rate: round2(s.rate) })), ratePerUnit: round2(avg), estimate: thousands(avg * factor), low: thousands(Math.min(...rates) * factor), high: thousands(Math.max(...rates) * factor), confidence: samples.length >= 5 ? 'good' : samples.length >= 3 ? 'fair' : 'low' };
}

/* ---------- dashboards ---------- */

const recentActivity = (actor: Actor, limit = 8) => AuditLog.find({ company: actor.companyId, resource: { $ne: 'auth' } } as any).select('userName action resource recordId label createdAt').sort({ createdAt: -1 }).limit(limit).lean();
const upcoming = async (actor: Actor) => {
  const pids = await visibleProjectIds(actor);
  return CalendarEvent.find({ ...base(actor), end: { $gte: new Date() }, ...(pids ? { $or: [{ project: { $in: pids } }, { attendees: actor.userId }] } : {}) } as any).select('title type start project').populate('project', 'name').sort({ start: 1 }).limit(5).lean();
};

const CARD = 'code name type status progress startDate endDate city state address contractValue builtUpArea coverPhoto manager milestones updatedAt';
/** Projects with what their picture cards show. Running projects first, then the largest. */
async function projectCards(actor: Actor, limit = 6, match: Match = {}) {
  const ids = await visibleProjectIds(actor);
  const rows: any[] = await Project.find({ ...base(actor), status: { $ne: 'cancelled' }, ...(ids ? { _id: { $in: ids } } : {}), ...match } as any).select(CARD).populate('manager', 'name jobTitle').lean();
  const order = ['active', 'on_hold', 'planning', 'completed'];
  return rows.sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || (b.contractValue ?? 0) - (a.contractValue ?? 0)).slice(0, limit).map(({ milestones, ...p }) => ({
    ...p, nextMilestone: (milestones ?? []).filter((m: any) => m.status !== 'completed').sort((a: any, b: any) => a.dueDate - b.dueDate).map((m: any) => ({ title: m.title, dueDate: m.dueDate }))[0] ?? null,
  }));
}
/** The latest photos of the projects the caller can see. */
async function recentPhotos(actor: Actor, limit = 6) {
  const ids = await visibleProjectIds(actor);
  const live = await Project.find({ ...base(actor), ...(ids ? { _id: { $in: ids } } : {}) } as any).distinct('_id');
  return ProjectPhoto.find({ company: actor.companyId, project: { $in: live }, stage: { $ne: 'design' }, ...(actor.scope === 'client' ? { shared: true } : {}) } as any).select('caption stage takenOn project').populate('project', 'name').sort({ takenOn: -1, _id: -1 }).limit(limit).lean();
}
/** Attendance of the last day that was marked; early in the morning today is still empty. */
async function latestAttendance(actor: Actor) {
  const match = { ...base(actor), ...(await projectMatch(actor)), date: { $lte: utcDay() } };
  const last: any = await Attendance.findOne(match as any).sort({ date: -1, _id: -1 }).select('date').lean();
  if (!last) return null;
  const c = await countBy(Attendance, { ...match, date: last.date });
  return { date: last.date, present: (c['present'] ?? 0) + (c['half_day'] ?? 0), away: (c['absent'] ?? 0) + (c['leave'] ?? 0) };
}
/** A forecast is never exact, so only a slip of more than two weeks counts as delayed. */
const isDelayed = (r: { delayDays: number }) => r.delayDays > 14;

async function adminDashboard(actor: Actor) {
  const b = base(actor);
  const projectCost = projectCosts(actor);
  const [cards, photos, attendance, equipment, materials, approvals, contracts, status, employees, contractors, expenses, bills, revenue, billed, flow, costs, risk, activity] = await Promise.all([
    projectCards(actor), recentPhotos(actor), latestAttendance(actor), countBy(Equipment, b), materialForecast(actor), approvalQueue(actor), total(Project, { ...b, status: { $in: ['active', 'on_hold', 'planning'] } }, 'contractValue'),
    countBy(Project, b), Employee.countDocuments({ ...b, status: { $ne: 'exited' } } as any), Contractor.countDocuments({ ...b, status: 'active' } as any),
    total(Expense, { ...b, status: 'approved' }, 'total'), total(Invoice, { ...b, type: 'payable', status: { $in: BILLED } }, 'total'),
    total(Payment, { ...b, direction: 'received', status: 'completed' }, 'amount'), total(Invoice, { ...b, type: 'receivable', status: { $in: BILLED } }, 'total'),
    cashflow(actor), projectCost, delayInsights(actor, projectCost), recentActivity(actor),
  ]);
  const n = Object.values(status).reduce((x, y) => x + y, 0);
  const running = costs.filter((c) => c.status === 'active' && c.budget > 0);
  const budget = round2(running.reduce((x, c) => x + c.budget, 0));
  const spent = round2(running.reduce((x, c) => x + c.actual, 0));
  return {
    cards, photos, attendance, equipment, materials: materials.slice(0, 6), approvals: approvals.slice(0, 5).map(({ transitions: _t, ...a }) => a),
    totals: {
      delayed: risk.filter(isDelayed).length, contractValue: contracts, budget, spent, budgetUsed: budget ? Math.round((spent / budget) * 100) : null, approvals: approvals.length, stockItems: materials.length, lowStock: materials.filter((m) => m.reorder).length,
      projects: n, active: status['active'] ?? 0, completed: status['completed'] ?? 0, pending: (status['planning'] ?? 0) + (status['on_hold'] ?? 0), employees, contractors, expenses: round2(expenses + bills), revenue, billed },
    projectStatus: status, cashflow: flow, projects: costs.filter((c) => c.status === 'active' || c.status === 'planning').map(({ byCategory: _b, ...c }) => c), risks: risk.slice(0, 5), activity,
  };
}

async function managerDashboard(actor: Actor) {
  const ids = await visibleProjectIds(actor);
  const b = base(actor);
  const pm = ids ? { project: { $in: ids } } : {};
  const projects: any[] = await Project.find({ ...b, ...(ids ? { _id: { $in: ids } } : {}), status: { $in: ['planning', 'active', 'on_hold'] } } as any).select('code name status progress endDate milestones').sort({ endDate: 1 }).lean();
  const projectCost = can(actor, 'budgets:read') ? projectCosts(actor) : undefined;
  const [cards, photos, taskStatus, overdue, myTasks, team, risks, costs, events] = await Promise.all([
    projectCards(actor), recentPhotos(actor), countBy(Task, { ...b, ...pm }), Task.countDocuments({ ...b, ...pm, status: { $ne: 'done' }, dueDate: { $lt: utcDay() } } as any),
    Task.find({ ...b, assignee: actor.userId, status: { $ne: 'done' } } as any).select('code title dueDate priority status project').populate('project', 'name').sort({ dueDate: 1 }).limit(6).lean(),
    Task.aggregate([
      { $match: { ...b, ...pm, assignee: { $ne: null } } },
      { $group: { _id: '$assignee', total: { $sum: 1 }, done: { $sum: { $cond: [{ $eq: ['$status', 'done'] }, 1, 0] } }, overdue: { $sum: { $cond: [{ $and: [{ $ne: ['$status', 'done'] }, { $gt: ['$dueDate', null] }, { $lt: ['$dueDate', utcDay()] }] }, 1, 0] } } } },
      { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'u' } }, { $unwind: '$u' }, { $project: { name: '$u.name', total: 1, done: 1, overdue: 1 } }, { $sort: { total: -1 } }, { $limit: 8 },
    ]),
    delayInsights(actor, projectCost), projectCost ?? null, upcoming(actor),
  ]);
  const milestones = projects.flatMap((p) => (p.milestones ?? []).filter((m: any) => m.status !== 'completed').map((m: any) => ({ project: p.name, projectId: idOf(p), title: m.title, dueDate: m.dueDate, overdue: m.dueDate < utcDay() }))).sort((x, y) => x.dueDate - y.dueDate).slice(0, 6);
  const open = Object.entries(taskStatus).filter(([k]) => k !== 'done').reduce((a, [, v]) => a + v, 0);
  return {
    cards, photos,
    totals: { projects: projects.length, openTasks: open, overdueTasks: overdue, atRisk: risks.filter((r) => r.level === 'high').length }, taskStatus, myTasks, team, risks: risks.slice(0, 5), milestones, events,
    projects: projects.map(({ milestones: _m, ...p }) => p), budgets: costs?.filter((c) => c.budget > 0 && c.status !== 'completed').map(({ byCategory: _b, ...c }) => c) ?? null,
  };
}

async function siteDashboard(actor: Actor) {
  const b = base(actor);
  const pm: Match = await projectMatch(actor);
  const today = utcDay();
  const [cards, photos, reports, reportedToday, attendance, trend, lowStock, inspections, equipment, tasks, incidents, events] = await Promise.all([
    projectCards(actor, 3, { status: { $in: ['active', 'on_hold', 'planning'] } }), recentPhotos(actor), can(actor, 'daily-reports:read') ? DailyReport.find({ ...b, ...pm } as any).select('code date status progress workSummary site').populate('site', 'name').sort({ date: -1, _id: -1 }).limit(5).lean() : [],
    DailyReport.countDocuments({ ...b, ...pm, date: today } as any), countBy(Attendance, { ...b, ...pm, date: today }),
    Attendance.aggregate([{ $match: { ...b, ...pm, date: { $gte: addDays(today, -13) } } }, { $group: { _id: '$date', present: { $sum: { $cond: [{ $in: ['$status', ['present', 'half_day']] }, 1, 0] } }, absent: { $sum: { $cond: [{ $in: ['$status', ['absent', 'leave']] }, 1, 0] } } } }, { $sort: { _id: 1 } }]),
    can(actor, 'inventory:read') ? materialForecast(actor) : [],
    can(actor, 'quality:read') ? QualityInspection.find({ ...b, ...pm, status: 'scheduled' } as any).select('code title type scheduledDate site').populate('site', 'name').sort({ scheduledDate: 1 }).limit(6).lean() : [],
    can(actor, 'equipment:read') ? countBy(Equipment, { ...b, ...(pm['project'] ? { project: { $in: [...pm['project'].$in, null] } } : {}) }) : {},
    Task.find({ ...b, assignee: actor.userId, status: { $ne: 'done' } } as any).select('code title dueDate priority status').sort({ dueDate: 1 }).limit(6).lean(),
    can(actor, 'safety:read') ? SafetyIncident.countDocuments({ ...b, ...pm, status: { $ne: 'closed' } } as any) : 0, upcoming(actor),
  ]);
  return {
    cards, photos,
    totals: { presentToday: (attendance['present'] ?? 0) + (attendance['half_day'] ?? 0), absentToday: (attendance['absent'] ?? 0) + (attendance['leave'] ?? 0), reportsToday: reportedToday, lowStock: (lowStock as any[]).filter((s) => s.reorder).length, pendingInspections: (inspections as any[]).length, openIncidents: incidents },
    reports, attendanceTrend: trend.map((t: any) => ({ date: t._id, present: t.present, absent: t.absent })), materials: (lowStock as any[]).slice(0, 7), inspections, equipment, tasks, events,
  };
}

export async function receivablesAging(actor: Actor, type: 'receivable' | 'payable' = 'receivable') {
  const rows: any[] = await Invoice.find({ ...base(actor), ...(await projectMatch(actor)), type, status: { $in: ['issued', 'partially_paid'] } } as any).select('code dueDate balance total client supplier contractor project').populate('client supplier contractor project', 'name').sort({ dueDate: 1 }).lean();
  return rows.map((i) => {
    const days = daysBetween(i.dueDate, new Date());
    return { id: idOf(i), code: i.code, party: i.client?.name ?? i.supplier?.name ?? i.contractor?.name ?? '', project: i.project?.name ?? '', dueDate: i.dueDate, total: i.total, balance: i.balance, daysOverdue: Math.max(0, days), bucket: days <= 0 ? 'Not due' : days <= 30 ? '1-30 days' : days <= 60 ? '31-60 days' : days <= 90 ? '61-90 days' : 'Over 90 days' };
  });
}

async function accountantDashboard(actor: Actor) {
  const b = { ...base(actor), ...(await projectMatch(actor)) };
  const [invoices, received, paid, expenses, pendingExpenses, aging, payables, flow, categories, costs, payments] = await Promise.all([
    countBy(Invoice, b), total(Payment, { ...b, direction: 'received', status: 'completed' }, 'amount'), total(Payment, { ...b, direction: 'paid', status: 'completed' }, 'amount'),
    total(Expense, { ...b, status: 'approved' }, 'total'), Expense.countDocuments({ ...b, status: 'pending_approval' } as any), receivablesAging(actor), receivablesAging(actor, 'payable'), cashflow(actor),
    Expense.aggregate([{ $match: { ...b, status: 'approved' } }, { $group: { _id: '$category', amount: { $sum: '$total' } } }, { $sort: { amount: -1 } }]),
    projectCosts(actor), Payment.find({ ...b, status: 'completed' } as any).select('code amount date direction method client supplier contractor').populate('client supplier contractor', 'name').sort({ date: -1, _id: -1 }).limit(6).lean(),
  ]);
  const buckets = ['Not due', '1-30 days', '31-60 days', '61-90 days', 'Over 90 days'].map((bucket) => ({ bucket, amount: round2(aging.filter((a) => a.bucket === bucket).reduce((s, a) => s + a.balance, 0)) }));
  const s = (l: { balance: number }[]) => round2(l.reduce((a, i) => a + i.balance, 0));
  return {
    totals: { invoices: Object.values(invoices).reduce((x, y) => x + y, 0), receivable: s(aging), overdue: s(aging.filter((a) => a.daysOverdue > 0)), payable: s(payables), received, paid, expenses, pendingExpenses },
    invoiceStatus: invoices, aging: buckets, overdueInvoices: aging.filter((a) => a.daysOverdue > 0).slice(0, 6), cashflow: flow, expenseCategories: categories.map((c: any) => ({ category: c._id, amount: c.amount })), budgets: costs.filter((c) => c.budget > 0).map(({ byCategory: _b, ...c }) => c), payments,
  };
}

async function clientDashboard(actor: Actor) {
  const b = base(actor);
  const ids = (await visibleProjectIds(actor)) ?? [];
  const client = new Types.ObjectId(actor.clientId ?? undefined);
  const [projects, invoices, payments, documents, complaints, notifications, profile] = await Promise.all([
    Project.find({ ...b, _id: { $in: ids } } as any).select('code name type status progress startDate endDate city state address coverPhoto milestones').lean() as Promise<any[]>,
    Invoice.find({ ...b, client, type: 'receivable', status: { $in: BILLED } } as any).select('code total balance dueDate status').sort({ dueDate: -1 }).lean() as Promise<any[]>,
    Payment.find({ ...b, client, direction: 'received', status: 'completed' } as any).select('code amount date method invoice').populate('invoice', 'code').sort({ date: -1, _id: -1 }).limit(6).lean(),
    ProjectDocument.find({ ...b, project: { $in: ids }, visibility: 'client' } as any).select('title category file createdAt').populate('file', 'name size').sort({ createdAt: -1 }).limit(6).lean(),
    Complaint.find({ ...b, client } as any).select('code subject status createdAt').sort({ createdAt: -1 }).limit(5).lean(),
    Notification.find({ user: actor.userId } as any).sort({ createdAt: -1 }).limit(5).lean(), Client.findById(client).select('name').lean() as Promise<any>,
  ]);
  return {
    client: profile?.name, totals: { projects: projects.length, billed: round2(invoices.reduce((a, i) => a + i.total, 0)), outstanding: round2(invoices.reduce((a, i) => a + i.balance, 0)), openComplaints: (complaints as any[]).filter((c) => !['closed', 'resolved'].includes(c.status)).length },
    photos: await recentPhotos(actor, 8), projects, invoices: invoices.slice(0, 6), payments, documents, complaints, notifications,
  };
}

export async function dashboard(actor: Actor) {
  // Company-wide figures require company-wide scope, whatever dashboard the role was given.
  const kind = actor.scope === 'client' ? 'client' : actor.dashboard === 'client' ? 'project_manager' : actor.dashboard === 'admin' && !(actor.scope === 'all' && can(actor, 'reports:read') && can(actor, 'invoices:read')) ? 'project_manager' : actor.dashboard === 'accountant' && !can(actor, 'invoices:read') ? 'project_manager' : actor.dashboard;
  const build = { admin: adminDashboard, project_manager: managerDashboard, site_engineer: siteDashboard, accountant: accountantDashboard, client: clientDashboard }[kind];
  return { kind, data: await build(actor) };
}

/* ---------- tabular reports ---------- */

export interface ReportColumn { key: string; label: string; type?: 'text' | 'number' | 'money' | 'date' | 'percent' }
export interface Report { key: string; title: string; columns: ReportColumn[]; rows: Record<string, unknown>[] }
const col = (key: string, label: string, type: ReportColumn['type'] = 'text'): ReportColumn => ({ key, label, type });

export const REPORTS: Record<string, { title: string; description: string; permission: string; run: (actor: Actor, q: { project?: string; from?: Date; to?: Date }) => Promise<Omit<Report, 'key' | 'title'>> }> = {
  'project-cost': {
    title: 'Project cost control', description: 'Budget, actual and committed cost for every project', permission: 'budgets:read',
    run: async (a, q) => ({ columns: [col('code', 'Code'), col('name', 'Project'), col('status', 'Status'), col('progress', 'Progress', 'percent'), col('budget', 'Budget', 'money'), col('actual', 'Actual', 'money'), col('committed', 'Committed', 'money'), col('variance', 'Remaining', 'money'), col('utilisation', 'Used', 'percent')], rows: (await projectCosts(a, q.project)).map(({ byCategory: _b, ...r }) => ({ ...r })) }),
  },
  cashflow: {
    title: 'Monthly cash flow', description: 'Payments received against payments made and direct expenses', permission: 'payments:read',
    run: async (a, q) => ({ columns: [col('month', 'Month'), col('income', 'Money in', 'money'), col('outflow', 'Money out', 'money'), col('net', 'Net', 'money')], rows: await cashflow(a, 12, q.project) }),
  },
  receivables: {
    title: 'Receivables aging', description: 'Unpaid client invoices by days overdue', permission: 'invoices:read',
    run: async (a) => ({ columns: [col('code', 'Invoice'), col('party', 'Client'), col('project', 'Project'), col('dueDate', 'Due', 'date'), col('total', 'Total', 'money'), col('balance', 'Balance', 'money'), col('daysOverdue', 'Days overdue', 'number'), col('bucket', 'Bucket')], rows: await receivablesAging(a) }),
  },
  payables: {
    title: 'Payables aging', description: 'Unpaid vendor invoices by days overdue', permission: 'invoices:read',
    run: async (a) => ({ columns: [col('code', 'Invoice'), col('party', 'Vendor'), col('project', 'Project'), col('dueDate', 'Due', 'date'), col('total', 'Total', 'money'), col('balance', 'Balance', 'money'), col('daysOverdue', 'Days overdue', 'number'), col('bucket', 'Bucket')], rows: await receivablesAging(a, 'payable') }),
  },
  'material-consumption': {
    title: 'Material consumption', description: 'Quantity and value of materials used on site', permission: 'inventory:read',
    run: async (a, q) => {
      const date = { ...(q.from ? { $gte: q.from } : {}), ...(q.to ? { $lte: q.to } : {}) };
      const rows = await StockMovement.aggregate([
        { $match: { ...base(a), ...(await projectMatch(a, q.project)), type: 'consumption', ...(Object.keys(date).length ? { date } : {}) } },
        { $group: { _id: { m: '$material', p: '$project' }, quantity: { $sum: '$quantity' }, value: { $sum: '$value' } } },
        { $lookup: { from: Material.collection.name, localField: '_id.m', foreignField: '_id', as: 'm' } }, { $lookup: { from: Project.collection.name, localField: '_id.p', foreignField: '_id', as: 'p' } },
        { $project: { _id: 0, material: { $first: '$m.name' }, unit: { $first: '$m.unit' }, project: { $first: '$p.name' }, quantity: 1, value: 1 } }, { $sort: { value: -1 } },
      ]);
      return { columns: [col('material', 'Material'), col('project', 'Project'), col('quantity', 'Quantity', 'number'), col('unit', 'Unit'), col('value', 'Value', 'money')], rows };
    },
  },
  attendance: {
    title: 'Labour attendance & wages', description: 'Days worked, overtime and accrued wages per worker', permission: 'attendance:read',
    run: async (a, q) => {
      const to = q.to ?? new Date();
      const rows = await Attendance.aggregate([
        { $match: { ...base(a), ...(await projectMatch(a, q.project)), personType: 'labour', date: { $gte: q.from ?? addDays(to, -30), $lte: to } } },
        { $group: { _id: '$labour', present: { $sum: { $switch: { branches: [{ case: { $eq: ['$status', 'present'] }, then: 1 }, { case: { $eq: ['$status', 'half_day'] }, then: 0.5 }], default: 0 } } }, absent: { $sum: { $cond: [{ $eq: ['$status', 'absent'] }, 1, 0] } }, overtime: { $sum: '$overtimeHours' }, wages: { $sum: '$wage' } } },
        { $lookup: { from: 'labours', localField: '_id', foreignField: '_id', as: 'l' } },
        { $project: { _id: 0, code: { $first: '$l.code' }, name: { $first: '$l.name' }, trade: { $first: '$l.trade' }, present: 1, absent: 1, overtime: 1, wages: 1 } }, { $sort: { name: 1 } },
      ]);
      return { columns: [col('code', 'Code'), col('name', 'Worker'), col('trade', 'Trade'), col('present', 'Days worked', 'number'), col('absent', 'Absent', 'number'), col('overtime', 'Overtime hours', 'number'), col('wages', 'Wages', 'money')], rows };
    },
  },
  suppliers: {
    title: 'Supplier performance', description: 'On-time delivery and spend by supplier', permission: 'purchases:read',
    run: async (a) => ({ columns: [col('code', 'Code'), col('name', 'Supplier'), col('orders', 'Orders', 'number'), col('received', 'Delivered', 'number'), col('overdue', 'Overdue', 'number'), col('onTimePercent', 'On time', 'percent'), col('spend', 'Spend', 'money')], rows: await supplierPerformance(a) }),
  },
};
