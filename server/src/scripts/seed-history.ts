import { AuditLog, Channel, Message, Notification, ProjectPhoto, User } from '../models';
import { resources } from '../resources/registry';
import { addDays, idOf, utcDay } from '../utils/helpers';

const HOUR = 3_600_000;
/** The business date that says when a record was most likely written, per module. */
const DATED: Record<string, string> = {
  expenses: 'date', invoices: 'issueDate', payments: 'date', purchases: 'orderDate', 'daily-reports': 'date', attendance: 'date', 'stock-movements': 'date',
  safety: 'occurredAt', maintenance: 'scheduledDate', quality: 'scheduledDate', tasks: 'startDate', projects: 'startDate', budgets: 'startDate',
};
/** Days before today for records without such a date: [oldest, newest]. */
const SPREAD: Record<string, [number, number]> = {
  users: [700, 640], clients: [690, 640], suppliers: [600, 420], materials: [590, 400], contractors: [560, 220], employees: [640, 300], architects: [520, 500], engineers: [500, 480],
  sites: [240, 30], budgets: [215, 40], schedule: [214, 206], labour: [120, 116], equipment: [620, 90], drawings: [150, 6], documents: [190, 4], tenders: [16, 16], quotations: [5, 2],
  'work-orders': [52, 3], calendar: [9, 1], complaints: [11, 3], support: [9, 1],
};

/**
 * The seed runs in seconds, so everything it writes carries the same minute. This gives records, approval steps,
 * the audit log, notifications and messages the dates they would have had. Demo data only: it writes past the models on purpose.
 */
export async function dateHistory(company: unknown): Promise<void> {
  const now = Date.now();
  const today = utcDay().getTime();
  /** A moment in site working hours (Indian time) that is never in the future. */
  const at = (day: number, seed: number): number => Math.min(utcDay(new Date(day)).getTime() + 3.5 * HOUR + ((seed * 47) % 540) * 60_000, now - (5 + (seed % 90)) * 60_000);
  const logs: any[] = await AuditLog.find({ company } as any).select('action resource recordId label note').sort({ _id: 1 }).lean();
  const byRecord = new Map<string, any[]>();
  for (const l of logs) if (l.recordId && l.action !== 'add_photo') { const k = `${l.resource}/${idOf(l.recordId)}`; byRecord.set(k, [...(byRecord.get(k) ?? []), l]); }
  const when = new Map<string, number>();
  const pending = new Map<string, number>();
  let n = 0;

  for (const def of resources) {
    const model: any = def.model;
    const docs: any[] = await model.find({ company }).sort({ _id: 1 }).lean();
    const range = SPREAD[def.key];
    const ops = docs.map((doc, i) => {
      n += 1;
      const trail = byRecord.get(`${def.key}/${idOf(doc)}`) ?? [];
      const own = DATED[def.key] ? doc[DATED[def.key]!] : null;
      const waiting = ['pending_approval', 'under_review', 'submitted'].includes(doc.status);
      let day = own ? new Date(own).getTime() : today - (range ? range[0] - ((range[0] - range[1]) * i) / Math.max(1, docs.length - 1) : 30) * 24 * HOUR;
      if (def.key === 'projects') day -= 70 * 24 * HOUR;
      // Work that is planned ahead was entered a few days ago; a request that still waits was sent in the last two days.
      if (waiting) day = today - (i % 3) * 24 * HOUR; else if (day > today) day = today - (2 + (i % 9)) * 24 * HOUR;
      const start = at(day, n * 7);
      // Steps follow each other by a few hours to a day, squeezed in when the record is recent.
      const gap = Math.min((3 + (n % 5) * 5) * HOUR, (now - 60_000 - start) / Math.max(1, trail.length));
      const times = trail.length ? trail.map((_, k) => start + k * gap) : [start];
      trail.forEach((l, k) => when.set(idOf(l), times[k]!));
      const last = times[times.length - 1]!;
      if (waiting) pending.set(idOf(doc), last);
      const steps = (doc.workflowLog ?? []) as any[];
      const set: any = { createdAt: new Date(times[0]!), updatedAt: new Date(last) };
      if (steps.length) set.workflowLog = steps.map((s, k) => ({ ...s, at: new Date(times[Math.min(k + 1, times.length - 1)]!) }));
      return { updateOne: { filter: { _id: doc._id }, update: { $set: set } } };
    });
    if (ops.length) await model.collection.bulkWrite(ops, { ordered: false });
  }

  const photos: any[] = await ProjectPhoto.find({ company } as any).select('caption takenOn').lean();
  for (const l of logs) {
    if (l.action === 'add_photo') { const p = photos.find((x) => x.caption === l.note); when.set(idOf(l), at(p ? new Date(p.takenOn).getTime() : today, ++n)); }
    if (l.action === 'muster') { const day = /\d{4}-\d\d-\d\d/.exec(l.note ?? '')?.[0]; when.set(idOf(l), at(day ? new Date(day).getTime() : today, 1 + (n++ % 12))); }
  }
  if (photos.length) await ProjectPhoto.collection.bulkWrite(photos.map((p, i) => ({ updateOne: { filter: { _id: p._id }, update: { $set: { createdAt: new Date(at(new Date(p.takenOn).getTime(), i)) } } } })));
  if (logs.length) await AuditLog.collection.bulkWrite(logs.map((l) => ({ updateOne: { filter: { _id: l._id }, update: { $set: { createdAt: new Date(when.get(idOf(l)) ?? now - HOUR) } } } })), { ordered: false });

  // Requests that were decided long ago no longer notify anyone.
  const notes: any[] = await Notification.find({ company } as any).lean();
  const drop: any[] = []; const keep: any[] = [];
  notes.forEach((x, i) => {
    const id = /[a-f\d]{24}/.exec(x.link ?? '')?.[0];
    if (x.kind === 'approval') { const t = id && pending.get(id); if (t) keep.push([x._id, t]); else drop.push(x._id); return; }
    const first = id ? logs.find((l) => idOf(l.recordId) === id && l.action === 'create') : null;
    const t = first ? when.get(idOf(first))! : at(today - (1 + (i % 12)) * 24 * HOUR, i);
    if (now - t < 45 * 24 * HOUR) keep.push([x._id, t]); else drop.push(x._id);
  });
  await Notification.deleteMany({ _id: { $in: drop } } as any);
  if (keep.length) await Notification.collection.bulkWrite(keep.map(([_id, t]) => ({ updateOne: { filter: { _id }, update: { $set: { createdAt: new Date(t), updatedAt: new Date(t), ...(now - t > 2 * 24 * HOUR ? { readAt: new Date(t + 4 * HOUR) } : {}) } } } })));

  for (const [c, channel] of (await Channel.find({ company } as any).lean() as any[]).entries()) {
    const talk: any[] = await Message.find({ channel: channel._id } as any).sort({ _id: 1 }).lean();
    if (!talk.length) continue;
    const spot = (k: number) => new Date(now - (35 + c * 150) * 60_000 - (talk.length - 1 - k) * 27 * 60_000);
    await Message.collection.bulkWrite(talk.map((m, k) => ({ updateOne: { filter: { _id: m._id }, update: { $set: { createdAt: spot(k) } } } })));
    await Channel.collection.updateOne({ _id: channel._id }, { $set: { lastMessageAt: spot(talk.length - 1), createdAt: new Date(addDays(utcDay(), -60)) } });
  }
  const people: any[] = await User.find({ company } as any).select('_id').lean();
  await User.collection.bulkWrite(people.map((u, i) => ({ updateOne: { filter: { _id: u._id }, update: { $set: { lastLoginAt: new Date(now - (1 + ((i * 7) % 40)) * HOUR) } } } })));
}
