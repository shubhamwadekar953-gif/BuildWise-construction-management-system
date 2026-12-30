import type { ResourceDefinition } from '../interfaces/resource';
import { Complaint, Drawing, Project, ProjectDocument, QualityInspection, SafetyIncident, SupportTicket } from '../models';
import { usersWithPermission } from '../services/access.service';
import { claimFile } from '../services/file.service';
import { notify } from '../services/notification.service';
import { conflict, invalid } from '../utils/errors';
import { idOf, oid } from '../utils/helpers';
import { ticketFlow } from './workflows';

/** New revisions go through the /versions endpoint so the history is never lost. */
const lockFile: ResourceDefinition['beforeSave'] = async (doc, _actor, isNew) => {
  if (!isNew && doc.isModified('file')) throw conflict('Upload a new version instead of replacing the file');
};
const firstVersion = (key: string): ResourceDefinition['afterSave'] => async (doc, actor, isNew) => {
  if (!isNew) return;
  await claimFile(doc.file, key, doc._id, actor);
  doc.versions.push({ file: doc.file, label: doc.revision ?? 'v1', note: 'Initial upload', uploadedBy: actor.userId, uploadedAt: new Date() });
  await doc.save();
};
const applyResolution: ResourceDefinition['beforeTransition'] = async (doc, t, _a, body) => {
  if (t.name === 'resolve') { doc.resolution = body.note; doc.resolvedAt = new Date(); }
  if (t.name === 'reopen') doc.resolvedAt = undefined;
};

export const complianceResources: ResourceDefinition[] = [
  {
    key: 'documents', label: 'Document', model: ProjectDocument, codePrefix: 'DOC', titleField: 'title', search: ['title', 'tags', 'description'], populate: ['project', 'file', 'createdBy'], readOnly: ['version'],
    clientFilter: () => ({ visibility: 'client' }), beforeSave: lockFile, afterSave: firstVersion('documents'),
  },
  {
    key: 'drawings', label: 'Drawing', model: Drawing, codePrefix: 'DRG', titleField: 'title', search: ['title', 'drawingNumber'], populate: ['project', 'file', 'createdBy'], beforeSave: lockFile, afterSave: firstVersion('drawings'), editableIn: ['draft', 'rejected'],
    transitions: [
      { name: 'submit', label: 'Submit for review', from: ['draft', 'rejected'], to: 'under_review', permission: 'update', requestsApproval: true },
      { name: 'approve', label: 'Approve for construction', from: ['under_review'], to: 'approved', permission: 'approve', separationOfDuties: true },
      { name: 'reject', label: 'Reject', from: ['under_review'], to: 'rejected', permission: 'approve', noteRequired: true, separationOfDuties: true },
      { name: 'supersede', label: 'Mark superseded', from: ['approved'], to: 'superseded', permission: 'approve' },
    ],
  },
  {
    key: 'quality', label: 'Inspection', model: QualityInspection, codePrefix: 'QC', titleField: 'title', search: ['title', 'findings'], dateField: 'scheduledDate', defaultSort: '-scheduledDate', populate: ['project', 'site', 'inspector'],
    readOnly: ['score', 'inspectedOn'], editableIn: ['scheduled'],
    transitions: [
      { name: 'pass', label: 'Record as passed', from: ['scheduled'], to: 'passed', permission: 'update' },
      { name: 'fail', label: 'Record as failed', from: ['scheduled'], to: 'failed', permission: 'update', noteRequired: true },
      { name: 'reinspect', label: 'Schedule re-inspection', from: ['failed'], to: 'scheduled', permission: 'update' },
      { name: 'close', label: 'Close', from: ['passed'], to: 'closed', permission: 'approve' },
    ],
    beforeTransition: async (doc, t) => {
      if (t.name === 'pass' && doc.checklist.some((c: any) => c.result === 'fail' || c.result === 'pending')) throw conflict('Every checklist item must pass (or be not applicable) before the inspection can pass');
      if (t.name === 'pass' || t.name === 'fail') doc.inspectedOn = new Date();
      if (t.name === 'reinspect') { doc.inspectedOn = undefined; for (const c of doc.checklist) if (c.result === 'fail') c.result = 'pending'; }
    },
    afterTransition: async (doc, t, actor) => {
      if (t.name !== 'fail') return;
      const p: any = await Project.findById(doc.project).select('manager').lean();
      await notify({ companyId: actor.companyId, userIds: [idOf(p?.manager)], kind: 'alert', email: true, title: `Inspection failed: ${doc.title}`, body: 'Rectify the findings and schedule a re-inspection.', link: `/quality/${idOf(doc)}` });
    },
  },
  {
    key: 'safety', label: 'Safety record', model: SafetyIncident, codePrefix: 'HSE', titleField: 'title', search: ['title', 'description'], dateField: 'occurredAt', defaultSort: '-occurredAt', populate: ['project', 'site', 'assignee', 'createdBy'], editableIn: ['open', 'investigating'], deletableIn: ['open'],
    transitions: [
      { name: 'investigate', label: 'Start investigation', from: ['open'], to: 'investigating', permission: 'update' },
      { name: 'close', label: 'Close', from: ['open', 'investigating'], to: 'closed', permission: 'approve' },
      { name: 'reopen', label: 'Reopen', from: ['closed'], to: 'investigating', permission: 'approve', noteRequired: true },
    ],
    beforeTransition: async (doc, t) => {
      if (t.name === 'close' && doc.type !== 'toolbox_talk' && !doc.correctiveAction) throw invalid([{ field: 'correctiveAction', message: 'Record the corrective action before closing' }], 'Record the corrective action before closing');
    },
    afterSave: async (doc, actor, isNew) => {
      if (!isNew || !['high', 'critical'].includes(doc.severity)) return;
      const users = await usersWithPermission(actor.companyId, 'safety:approve', doc.project);
      await notify({ companyId: actor.companyId, userIds: users.filter((u) => u !== actor.userId), kind: 'alert', email: true, title: `${doc.severity === 'critical' ? 'Critical' : 'High'} safety report: ${doc.title}`, body: doc.description.slice(0, 200), link: `/safety/${idOf(doc)}` });
    },
  },
  {
    key: 'complaints', label: 'Complaint', model: Complaint, codePrefix: 'CMP', titleField: 'subject', search: ['subject', 'description'], populate: ['project', 'client', 'assignee', 'createdBy'], readOnly: ['resolution', 'resolvedAt'], editableIn: ['open', 'in_progress'], deletableIn: ['open', 'closed'],
    clientFilter: (a) => ({ client: oid(a.clientId) }), clientHidden: ['assignee'], transitions: ticketFlow, beforeTransition: applyResolution,
    beforeSave: async (doc) => { const p: any = await Project.findById(doc.project).select('client').lean(); doc.client = p?.client; },
    afterSave: async (doc, actor, isNew) => {
      if (!isNew) return;
      const users = await usersWithPermission(actor.companyId, 'complaints:update', doc.project);
      await notify({ companyId: actor.companyId, userIds: users.filter((u) => u !== actor.userId), kind: 'alert', title: `New complaint: ${doc.subject}`, link: `/complaints/${idOf(doc)}`, email: true });
    },
  },
  {
    key: 'support', label: 'Support ticket', model: SupportTicket, codePrefix: 'TKT', titleField: 'subject', search: ['subject', 'description'], populate: ['assignee', 'createdBy'], readOnly: ['resolution', 'resolvedAt'], editableIn: ['open', 'in_progress'], deletableIn: ['open', 'closed'],
    clientFilter: (a) => ({ createdBy: oid(a.userId) }), ownOnlyUnless: 'support:update', transitions: ticketFlow, beforeTransition: applyResolution,
  },
];
