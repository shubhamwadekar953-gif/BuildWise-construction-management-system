import type { ResourceDefinition } from '../interfaces/resource';
import { Budget, CalendarEvent, DailyReport, Project, ScheduleActivity, Site, Task, WorkOrder } from '../models';
import { notify } from '../services/notification.service';
import { validateDependencies } from '../services/schedule.service';
import { conflict, forbidden } from '../utils/errors';
import { idOf, oid, utcDay } from '../utils/helpers';
import { approvalFlow, EDITABLE } from './workflows';

export const projectResources: ResourceDefinition[] = [
  {
    key: 'projects', label: 'Project', model: Project, codePrefix: 'PRJ', titleField: 'name', search: ['name', 'city'], dateField: 'startDate',
    populate: ['client', 'manager', 'team'], sumField: 'contractValue',
    readOnly: ['coverPhoto'],
    protectedFields: [{ fields: ['estimatedCost'], permission: 'budgets:read' }],
    clientFilter: (a) => ({ client: oid(a.clientId) }), clientHidden: ['estimatedCost', 'team'],
    beforeSave: async (doc, actor) => {
      // Scoped managers cannot create a project they would immediately lose sight of.
      if (actor.scope === 'assigned' && ![idOf(doc.manager), ...doc.team.map(idOf)].includes(actor.userId)) throw forbidden('Keep yourself as manager or team member of the project');
    },
    afterSave: async (doc, actor, isNew) => {
      if (isNew) await notify({ companyId: actor.companyId, userIds: [idOf(doc.manager), ...doc.team.map(idOf)].filter((u) => u !== actor.userId), title: `You were added to ${doc.name}`, link: `/projects/${idOf(doc)}` });
    },
  },
  {
    key: 'sites', label: 'Site', model: Site, codePrefix: 'SITE', titleField: 'name', search: ['name', 'city', 'permitNumber'], populate: ['project', 'supervisor'],
  },
  {
    key: 'daily-reports', label: 'Daily report', model: DailyReport, codePrefix: 'DPR', titleField: 'date', search: ['workSummary'], dateField: 'date', defaultSort: '-date', populate: ['project', 'site', 'createdBy'],
    editableIn: ['draft', 'rejected'],
    transitions: [
      { name: 'submit', label: 'Submit', from: ['draft', 'rejected'], to: 'submitted', permission: 'update', requestsApproval: true },
      { name: 'approve', label: 'Approve', from: ['submitted'], to: 'approved', permission: 'approve', separationOfDuties: true },
      { name: 'reject', label: 'Send back', from: ['submitted'], to: 'rejected', permission: 'approve', noteRequired: true, separationOfDuties: true },
    ],
    beforeSave: async (doc) => { if (doc.date) doc.date = utcDay(doc.date); },
    afterTransition: async (doc, t) => {
      // An approved report is the source of truth for physical progress; older reports never roll it back.
      if (t.name !== 'approve' || !doc.progress) return;
      const newer = await DailyReport.exists({ project: doc.project, status: 'approved', isDeleted: false, date: { $gt: doc.date } } as any);
      if (!newer) await Project.updateOne({ _id: doc.project, status: { $nin: ['completed', 'cancelled'] } } as any, { progress: doc.progress });
    },
  },
  {
    key: 'schedule', label: 'Activity', model: ScheduleActivity, codePrefix: 'ACT', titleField: 'name', search: ['name', 'wbs'], dateField: 'startDate', defaultSort: 'startDate', populate: ['project', 'assignee', 'dependencies'],
    beforeSave: validateDependencies,
  },
  {
    key: 'tasks', label: 'Task', model: Task, codePrefix: 'TSK', titleField: 'title', search: ['title', 'tags'], dateField: 'dueDate', populate: ['project', 'assignee'],
    beforeSave: async (doc, actor, isNew) => { doc.$locals.reassigned = doc.assignee && idOf(doc.assignee) !== actor.userId && (isNew || doc.isModified('assignee')); },
    afterSave: async (doc, actor) => {
      if (doc.$locals.reassigned) await notify({ companyId: actor.companyId, userIds: [idOf(doc.assignee)], title: `Task assigned: ${doc.title}`, body: doc.dueDate ? `Due ${doc.dueDate.toISOString().slice(0, 10)}` : undefined, link: `/tasks/${idOf(doc)}`, email: true });
    },
  },
  {
    key: 'work-orders', label: 'Work order', model: WorkOrder, codePrefix: 'WO', titleField: 'title', search: ['title'], dateField: 'startDate', populate: ['project', 'site', 'contractor', 'quotation'], sumField: 'total',
    readOnly: ['subtotal', 'taxTotal', 'total', 'completedAt', 'progress'], editableIn: EDITABLE, deletableIn: ['draft', 'rejected', 'cancelled'],
    transitions: [
      ...approvalFlow,
      { name: 'start', label: 'Start work', from: ['approved'], to: 'in_progress', permission: 'update' },
      { name: 'complete', label: 'Mark complete', from: ['in_progress'], to: 'completed', permission: 'approve' },
      { name: 'cancel', label: 'Cancel', from: ['draft', 'pending_approval', 'approved', 'in_progress'], to: 'cancelled', permission: 'approve', noteRequired: true },
    ],
    beforeTransition: async (doc, t) => { if (t.name === 'complete') { doc.progress = 100; doc.completedAt = new Date(); } },
  },
  {
    key: 'budgets', label: 'Budget', model: Budget, codePrefix: 'BUD', titleField: 'name', search: ['name'], populate: ['project'], sumField: 'total', readOnly: ['subtotal', 'total'], editableIn: EDITABLE,
    transitions: approvalFlow,
    beforeTransition: async (doc, t) => {
      // One approved budget per project: a new approval supersedes the previous one.
      if (t.name === 'approve') await Budget.updateMany({ company: doc.company, project: doc.project, status: 'approved', _id: { $ne: doc._id } } as any, { status: 'superseded' });
    },
  },
  {
    key: 'calendar', label: 'Event', model: CalendarEvent, titleField: 'title', search: ['title', 'location'], dateField: 'start', defaultSort: 'start', populate: ['project', 'attendees'],
    afterSave: async (doc, actor, isNew) => {
      if (isNew) await notify({ companyId: actor.companyId, userIds: doc.attendees.map(idOf).filter((u: string) => u !== actor.userId), title: `Invitation: ${doc.title}`, body: doc.start.toISOString().slice(0, 16).replace('T', ' ') + ' UTC', link: '/calendar' });
    },
    beforeDelete: async (doc, actor) => {
      if (idOf(doc.createdBy) !== actor.userId && actor.scope !== 'all') throw conflict('Only the organiser can delete this event');
    },
  },
];
