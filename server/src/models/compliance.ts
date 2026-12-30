import { PRIORITY } from '../constants/enums';
import { schemaOf, oneOf, ref, reqText, tenantModel, text } from './base';

const version = schemaOf({ file: ref('FileAsset', { required: true }), label: String, note: text({ maxlength: 500 }), uploadedBy: ref('User'), uploadedAt: Date });

export const ProjectDocument = tenantModel('Document', {
  title: reqText(), category: oneOf(['contract', 'permit', 'specification', 'report', 'correspondence', 'certificate', 'photo', 'other'], 'other'),
  project: ref('Project', { required: true }), description: text(), tags: [String], visibility: oneOf(['internal', 'client'], 'internal'), expiryDate: Date,
  file: ref('FileAsset', { required: [true, 'Attach a file'] }), version: { type: Number, default: 1 }, versions: [version],
}, { indexes: [{ expiryDate: 1 }] });

export const Drawing = tenantModel('Drawing', {
  drawingNumber: reqText(80), title: reqText(), discipline: oneOf(['architectural', 'structural', 'electrical', 'plumbing', 'mechanical', 'landscape'], 'architectural'),
  project: ref('Project', { required: true }), revision: { type: String, trim: true, required: true, maxlength: 10, default: 'R0' }, scale: text({ maxlength: 30 }), notes: text(),
  file: ref('FileAsset', { required: [true, 'Attach the drawing file'] }), versions: [version],
  status: { type: String, enum: ['draft', 'under_review', 'approved', 'rejected', 'superseded'], default: 'draft' },
}, { unique: [['project', 'drawingNumber']] });

export const QualityInspection = tenantModel('QualityInspection', {
  title: reqText(), project: ref('Project', { required: true }), site: ref('Site'),
  type: oneOf(['concrete', 'steel', 'masonry', 'electrical', 'plumbing', 'finishing', 'material_test', 'handover'], 'concrete'),
  inspector: ref('User', { required: true }), scheduledDate: { type: Date, required: true }, inspectedOn: Date,
  checklist: [schemaOf({ item: reqText(300), result: oneOf(['pending', 'pass', 'fail', 'na'], 'pending'), remarks: text({ maxlength: 500 }) })],
  score: { type: Number, min: 0, max: 100 }, findings: text(),
  status: { type: String, enum: ['scheduled', 'passed', 'failed', 'closed'], default: 'scheduled' },
}, {
  indexes: [{ scheduledDate: 1 }],
  setup: (s) => s.pre('validate', function (this: any) {
    const rated = (this.checklist ?? []).filter((c: any) => c.result === 'pass' || c.result === 'fail');
    this.score = rated.length ? Math.round((rated.filter((c: any) => c.result === 'pass').length / rated.length) * 100) : undefined;
  }),
});

export const SafetyIncident = tenantModel('SafetyIncident', {
  title: reqText(), type: oneOf(['incident', 'near_miss', 'hazard', 'ppe_violation', 'toolbox_talk'], 'hazard'), severity: oneOf(PRIORITY, 'medium'),
  project: ref('Project', { required: true }), site: ref('Site'), occurredAt: { type: Date, required: true }, description: text({ required: true }),
  peopleAffected: { type: Number, min: 0, default: 0 }, lostDays: { type: Number, min: 0, default: 0 }, assignee: ref('User'), dueDate: Date, rootCause: text(), correctiveAction: text(),
  status: { type: String, enum: ['open', 'investigating', 'closed'], default: 'open' },
}, { indexes: [{ occurredAt: -1 }] });

export const Complaint = tenantModel('Complaint', {
  subject: reqText(), project: ref('Project', { required: true }), client: ref('Client'), category: oneOf(['quality', 'delay', 'billing', 'safety', 'communication', 'other'], 'quality'),
  priority: oneOf(PRIORITY, 'medium'), description: text({ required: true }), assignee: ref('User'), resolution: text(), resolvedAt: Date,
  status: { type: String, enum: ['open', 'in_progress', 'resolved', 'closed'], default: 'open' },
});

export const SupportTicket = tenantModel('SupportTicket', {
  subject: reqText(), category: oneOf(['access', 'bug', 'data', 'how_to', 'feature_request', 'other'], 'how_to'), priority: oneOf(PRIORITY, 'medium'),
  description: text({ required: true }), assignee: ref('User'), resolution: text(), resolvedAt: Date,
  status: { type: String, enum: ['open', 'in_progress', 'resolved', 'closed'], default: 'open' },
});
