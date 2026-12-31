import { COST_CATEGORIES, PHOTO_STAGES, PRIORITY } from '../constants/enums';
import { round2, sum } from '../utils/helpers';
import { schemaOf, address, defineModel, computeTotals, dateOrder, latitude, lineItem, longitude, money, oneOf, percent, ref, reqText, requireItems, tenantModel, text, totals } from './base';

const milestone = schemaOf({
  title: reqText(), dueDate: { type: Date, required: true }, completedOn: Date,
  status: oneOf(['pending', 'in_progress', 'completed'], 'pending'),
});

export const Project = tenantModel('Project', {
  name: reqText(), description: text(),
  type: oneOf(['residential', 'commercial', 'industrial', 'infrastructure', 'renovation'], 'residential', { required: true }),
  status: oneOf(['planning', 'active', 'on_hold', 'completed', 'cancelled'], 'planning'),
  priority: oneOf(PRIORITY, 'medium'),
  client: ref('Client'), manager: ref('User', { required: true }), team: [ref('User')],
  startDate: { type: Date, required: true }, endDate: { type: Date, required: true }, actualEndDate: Date,
  contractValue: money(), estimatedCost: money(), progress: percent(), builtUpArea: { type: Number, min: 0 },
  ...address, latitude, longitude, milestones: [milestone], coverPhoto: ref('ProjectPhoto'),
}, {
  indexes: [{ manager: 1 }, { team: 1 }, { client: 1 }],
  setup: (s) => {
    dateOrder(s, 'startDate', 'endDate', 'End date must be after the start date');
    s.pre('validate', function (this: any) {
      if (this.isModified('status') && this.status === 'completed') { this.progress = 100; this.actualEndDate ??= new Date(); }
      for (const m of this.milestones ?? []) if (m.status === 'completed') m.completedOn ??= new Date(); else m.completedOn = undefined;
    });
  },
});

/** Photographs are resized on arrival; the original, with its location data, is not kept. */
export const ProjectPhoto = defineModel('ProjectPhoto', schemaOf({
  company: ref('Company', { required: true }), project: ref('Project', { required: true }), stage: oneOf(PHOTO_STAGES, 'structure', { required: true }),
  caption: text({ maxlength: 200 }), credit: text({ maxlength: 200 }), takenOn: { type: Date, required: true }, shared: { type: Boolean, default: false },
  width: Number, height: Number, size: Number, imageKey: { type: String, required: true, select: false }, thumbKey: { type: String, required: true, select: false }, uploadedBy: ref('User'),
}, { timestamps: true }).index({ company: 1, project: 1, takenOn: -1 }));

export const Site = tenantModel('Site', {
  name: reqText(), project: ref('Project', { required: true }), supervisor: ref('User'),
  status: oneOf(['active', 'inactive', 'closed'], 'active'), ...address, latitude, longitude,
  geofenceRadiusM: { type: Number, min: 20, max: 10000 }, area: { type: Number, min: 0 }, startDate: Date,
  permitNumber: text({ maxlength: 80 }), permitExpiry: Date,
});

export const DailyReport = tenantModel('DailyReport', {
  project: ref('Project', { required: true }), site: ref('Site', { required: true }), date: { type: Date, required: true },
  weather: oneOf(['clear', 'cloudy', 'rain', 'storm', 'extreme_heat'], 'clear'), temperature: { type: Number, min: -50, max: 60 },
  workSummary: text({ required: true }), progress: percent(), labourCount: { type: Number, min: 0, default: 0 },
  delayHours: { type: Number, min: 0, max: 24, default: 0 }, issues: text(),
  workItems: [schemaOf({ activity: reqText(300), quantity: { type: Number, min: 0 }, unit: text({ maxlength: 20 }), location: text({ maxlength: 200 }) })],
  status: { type: String, enum: ['draft', 'submitted', 'approved', 'rejected'], default: 'draft' },
}, { sorts: [{ date: -1 }], unique: [['site', 'date']] });

export const Task = tenantModel('Task', {
  title: reqText(), description: text(), project: ref('Project', { required: true }), assignee: ref('User'),
  status: oneOf(['todo', 'in_progress', 'review', 'done', 'blocked'], 'todo'), priority: oneOf(PRIORITY, 'medium'),
  startDate: Date, dueDate: Date, completedAt: Date, estimatedHours: { type: Number, min: 0 },
  checklist: [schemaOf({ text: reqText(300), done: { type: Boolean, default: false } })], tags: [String],
}, {
  // The last one answers "open and overdue tasks per project" without reading the tasks themselves.
  indexes: [{ assignee: 1, status: 1 }, { dueDate: 1 }, { isDeleted: 1, status: 1, project: 1, dueDate: 1 }],
  setup: (s) => {
    dateOrder(s, 'startDate', 'dueDate', 'Due date must be after the start date');
    s.pre('validate', function (this: any) { if (this.status === 'done') this.completedAt ??= new Date(); else this.completedAt = undefined; });
  },
});

export const WorkOrder = tenantModel('WorkOrder', {
  title: reqText(), project: ref('Project', { required: true }), site: ref('Site'), contractor: ref('Contractor', { required: true }),
  quotation: ref('Quotation'), description: text(), startDate: { type: Date, required: true }, endDate: { type: Date, required: true },
  items: requireItems(lineItem()), ...totals, retentionPercent: percent(5), progress: percent(), completedAt: Date,
  status: { type: String, enum: ['draft', 'pending_approval', 'approved', 'rejected', 'in_progress', 'completed', 'cancelled'], default: 'draft' },
}, { indexes: [{ isDeleted: 1, status: 1, project: 1, total: 1 }], setup: (s) => { dateOrder(s, 'startDate', 'endDate', 'End date must be after the start date'); s.pre('validate', function () { computeTotals(this); }); } });

export const ScheduleActivity = tenantModel('ScheduleActivity', {
  name: reqText(), project: ref('Project', { required: true }), wbs: text({ maxlength: 30 }),
  startDate: { type: Date, required: true }, endDate: { type: Date, required: true }, progress: percent(),
  isMilestone: { type: Boolean, default: false }, dependencies: [ref('ScheduleActivity')], assignee: ref('User'), plannedCost: money(),
}, { sorts: [{ startDate: 1 }], indexes: [{ project: 1, startDate: 1 }], setup: (s) => dateOrder(s, 'startDate', 'endDate', 'End date must be after the start date') });

export const Budget = tenantModel('Budget', {
  name: reqText(), project: ref('Project', { required: true }), contingencyPercent: percent(5), notes: text(),
  lines: {
    type: [schemaOf({ category: oneOf(COST_CATEGORIES, undefined, { required: true }), description: text({ maxlength: 300 }), amount: { ...money(), required: true } })],
    validate: { validator: (v: unknown[]) => v.length > 0, message: 'Add at least one budget line' },
  },
  subtotal: money(), total: money(),
  status: { type: String, enum: ['draft', 'pending_approval', 'approved', 'rejected', 'superseded'], default: 'draft' },
}, {
  setup: (s) => s.pre('validate', function (this: any) {
    this.subtotal = sum(this.lines ?? [], (l: any) => l.amount);
    this.total = round2(this.subtotal * (1 + (this.contingencyPercent || 0) / 100));
  }),
});

export const CalendarEvent = tenantModel('CalendarEvent', {
  title: reqText(), type: oneOf(['meeting', 'inspection', 'delivery', 'deadline', 'site_visit', 'other'], 'meeting'),
  start: { type: Date, required: true }, end: { type: Date, required: true }, allDay: { type: Boolean, default: false },
  project: ref('Project'), location: text({ maxlength: 300 }), attendees: [ref('User')], description: text(),
}, { sorts: [{ start: 1 }], setup: (s) => dateOrder(s, 'start', 'end', 'End must be after the start') });
