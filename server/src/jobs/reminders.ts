import cron from 'node-cron';
import { logger } from '../config/logger';
import { Company, Contractor, Equipment, Invoice, ProjectDocument, Site, Task } from '../models';
import { usersWithPermission } from '../services/access.service';
import { removeAbandonedUploads } from '../services/file.service';
import { notify } from '../services/notification.service';
import { addDays, idOf, utcDay } from '../utils/helpers';

const day = (d: Date) => d.toISOString().slice(0, 10);

/** Daily reminders. Dedupe keys make repeated runs harmless. */
export async function runReminders(now = new Date()): Promise<void> {
  const today = utcDay(now);
  for (const c of (await Company.find({ status: 'active' }).select('settings').lean()) as any[]) {
    const companyId = idOf(c);
    const base = { company: c._id, isDeleted: false };
    const soon = addDays(today, c.settings?.reminderLeadDays ?? 3);
    const send = (userIds: string[], title: string, link: string, key: string, body?: string) => notify({ companyId, userIds, title, body, link, kind: 'reminder', dedupeKey: key, email: true });

    for (const t of (await Task.find({ ...base, status: { $ne: 'done' }, assignee: { $ne: null }, dueDate: { $lte: soon } } as any).select('title dueDate assignee').lean()) as any[]) {
      const late = t.dueDate < today;
      await send([idOf(t.assignee)], `${late ? 'Overdue' : 'Due soon'}: ${t.title}`, `/tasks/${idOf(t)}`, `task:${idOf(t)}:${day(t.dueDate)}:${late}`, `Due ${day(t.dueDate)}`);
    }
    const finance = await usersWithPermission(companyId, 'invoices:update');
    for (const i of (await Invoice.find({ ...base, status: { $in: ['issued', 'partially_paid'] }, dueDate: { $lte: soon } } as any).select('code dueDate balance type').lean()) as any[]) {
      const late = i.dueDate < today;
      await send(finance, `${i.type === 'payable' ? 'Bill' : 'Invoice'} ${i.code} ${late ? 'is overdue' : 'is due soon'}`, `/invoices/${idOf(i)}`, `invoice:${idOf(i)}:${late}`, `Balance ${i.balance}, due ${day(i.dueDate)}`);
    }
    for (const e of (await Equipment.find({ ...base, status: { $ne: 'retired' }, nextServiceDate: { $lte: soon } } as any).select('name nextServiceDate project').lean()) as any[]) {
      await send(await usersWithPermission(companyId, 'maintenance:create', e.project), `Service due: ${e.name}`, `/equipment/${idOf(e)}`, `service:${idOf(e)}:${day(e.nextServiceDate)}`, `Scheduled for ${day(e.nextServiceDate)}`);
    }
    const month = addDays(today, 30);
    for (const s of (await Site.find({ ...base, status: 'active', permitExpiry: { $lte: month } } as any).select('name permitExpiry project').lean()) as any[]) {
      await send(await usersWithPermission(companyId, 'sites:update', s.project), `Permit expiring: ${s.name}`, `/sites/${idOf(s)}`, `permit:${idOf(s)}:${day(s.permitExpiry)}`, `Expires ${day(s.permitExpiry)}`);
    }
    for (const d of (await ProjectDocument.find({ ...base, expiryDate: { $lte: month } } as any).select('title expiryDate createdBy').lean()) as any[]) {
      await send([idOf(d.createdBy)], `Document expiring: ${d.title}`, `/documents/${idOf(d)}`, `document:${idOf(d)}:${day(d.expiryDate)}`, `Expires ${day(d.expiryDate)}`);
    }
    for (const k of (await Contractor.find({ ...base, status: 'active', $or: [{ licenseExpiry: { $lte: month } }, { insuranceExpiry: { $lte: month } }] } as any).select('name licenseExpiry insuranceExpiry').lean()) as any[]) {
      const first = [k.licenseExpiry, k.insuranceExpiry].filter(Boolean).sort((a, b) => a - b)[0];
      await send(await usersWithPermission(companyId, 'contractors:update'), `Licence or insurance expiring: ${k.name}`, `/contractors/${idOf(k)}`, `contractor:${idOf(k)}:${day(first)}`, `First expiry ${day(first)}`);
    }
  }
}

export function startJobs() {
  const run = async () => {
    await runReminders().catch((err) => logger.error({ err }, 'reminder job failed'));
    await removeAbandonedUploads().catch((err) => logger.error({ err }, 'upload clean-up failed'));
  };
  void run();
  return cron.schedule('0 7 * * *', run);
}
