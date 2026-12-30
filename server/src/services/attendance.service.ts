import type { Actor } from '../interfaces';
import { Attendance, Company, Employee, Labour, Site } from '../models';
import { inTransaction } from '../config/database';
import { badRequest, conflict, invalid, notFound } from '../utils/errors';
import { idOf, round2, utcDay } from '../utils/helpers';
import { assertProjectAccess } from './access.service';
import { audit } from './audit.service';

const HOURS_PER_DAY = 8;
const OVERTIME_FACTOR = 1.5;

export function distanceMetres(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(rad(bLat - aLat) / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(rad(bLng - aLng) / 2) ** 2;
  return Math.round(2 * 6_371_000 * Math.asin(Math.sqrt(h)));
}

export function wageFor(status: string, dailyWage: number, overtimeHours: number): number {
  const base = status === 'present' ? 1 : status === 'half_day' ? 0.5 : 0;
  return base ? round2(dailyWage * base + (dailyWage / HOURS_PER_DAY) * OVERTIME_FACTOR * (overtimeHours || 0)) : 0;
}

/** Fills everything that is derived: day, project, wage and geofence result. */
export async function prepareAttendance(doc: any, actor: Actor): Promise<void> {
  if (!doc.site || !doc.date) return;
  doc.date = utcDay(doc.date);
  if (doc.date > utcDay(new Date(Date.now() + 14 * 3_600_000))) throw invalid([{ field: 'date', message: 'Attendance cannot be marked for a future date' }]);
  const site = await Site.findOne({ _id: doc.site, company: actor.companyId, isDeleted: false } as any).lean() as any;
  if (!site) throw notFound('Site not found');
  doc.project = site.project;
  if (!['present', 'half_day'].includes(doc.status)) doc.overtimeHours = 0;
  if (doc.personType === 'labour' && doc.labour) {
    const worker: any = await Labour.findById(doc.labour).select('dailyWage').lean();
    doc.wage = wageFor(doc.status, worker?.dailyWage ?? 0, doc.overtimeHours);
  } else doc.wage = 0;
  if (doc.latitude != null && doc.longitude != null && site.latitude != null && site.longitude != null) {
    const company: any = await Company.findById(actor.companyId).select('settings').lean();
    doc.distanceM = distanceMetres(doc.latitude, doc.longitude, site.latitude, site.longitude);
    doc.withinGeofence = doc.distanceM <= (site.geofenceRadiusM ?? company?.settings?.geofenceRadiusM ?? 300);
  }
}

export interface MusterEntry { labour?: string; employee?: string; status: string; overtimeHours?: number; remarks?: string }

/** Saves a whole site's muster roll for one day; existing entries are updated. */
export async function markMuster(actor: Actor, input: { site: string; date: Date; entries: MusterEntry[] }) {
  return inTransaction(async () => {
    const site: any = await Site.findOne({ _id: input.site, company: actor.companyId, isDeleted: false } as any).lean();
    if (!site) throw notFound('Site not found');
    await assertProjectAccess(actor, site.project);
    for (const [Model, key] of [[Labour, 'labour'], [Employee, 'employee']] as const) {
      const ids = [...new Set(input.entries.map((e) => e[key]).filter(Boolean))];
      if (ids.length !== (await Model.countDocuments({ _id: { $in: ids }, company: actor.companyId, isDeleted: false } as any))) throw badRequest('The list contains an unknown person');
    }
    const date = utcDay(input.date);
    for (const e of input.entries) {
      const personType = e.labour ? 'labour' : 'employee';
      const person = { [personType]: e.labour ?? e.employee };
      const doc = (await Attendance.findOne({ company: actor.companyId, date, ...person, isDeleted: false } as any)) ??
        new Attendance({ company: actor.companyId, date, personType, ...person, createdBy: actor.userId });
      if (!doc.isNew && idOf(doc.site) !== input.site && doc.status !== 'absent') throw conflict('Someone on this list is already marked at another site today');
      doc.set({ site: input.site, status: e.status, overtimeHours: e.overtimeHours ?? 0, remarks: e.remarks, updatedBy: actor.userId });
      await prepareAttendance(doc, actor);
      await doc.save();
    }
    await audit(actor, 'muster', 'attendance', { label: site.name }, { note: `${input.entries.length} entries for ${date.toISOString().slice(0, 10)}` });
    return { saved: input.entries.length };
  });
}

/** Self-service check-in/out for the employee linked to the signed-in user. */
export async function clock(actor: Actor, input: { site: string; latitude: number; longitude: number; direction: 'in' | 'out'; date: Date }) {
  const employee: any = await Employee.findOne({ company: actor.companyId, user: actor.userId, isDeleted: false } as any).lean();
  if (!employee) throw badRequest('Your login is not linked to an employee record. Ask an administrator to link it.');
  const site: any = await Site.findOne({ _id: input.site, company: actor.companyId, isDeleted: false } as any).lean();
  if (!site) throw notFound('Site not found');
  await assertProjectAccess(actor, site.project);
  const date = utcDay(input.date);
  let doc = await Attendance.findOne({ company: actor.companyId, date, employee: employee._id, isDeleted: false } as any);
  if (input.direction === 'in') {
    if (doc?.checkIn) throw conflict('You are already checked in today');
    doc ??= new Attendance({ company: actor.companyId, date, personType: 'employee', employee: employee._id, createdBy: actor.userId });
    doc.set({ site: input.site, status: 'present', checkIn: new Date(), latitude: input.latitude, longitude: input.longitude });
  } else {
    if (!doc?.checkIn) throw conflict('Check in first');
    if (doc.checkOut) throw conflict('You are already checked out today');
    doc.checkOut = new Date();
  }
  doc.updatedBy = actor.userId;
  await prepareAttendance(doc, actor);
  await doc.save();
  await audit(actor, `check_${input.direction}`, 'attendance', { _id: doc._id, label: employee.name });
  return doc.toObject();
}
