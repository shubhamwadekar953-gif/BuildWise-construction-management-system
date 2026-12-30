import { Schema } from 'mongoose';
import { schemaOf, defineModel, ref, reqText, text } from './base';

export const Counter = defineModel('Counter', schemaOf({ company: ref('Company'), prefix: String, seq: { type: Number, default: 0 } }).index({ company: 1, prefix: 1 }, { unique: true }));

export const FileAsset = defineModel('FileAsset', schemaOf({
  company: ref('Company', { required: true }), name: { type: String, required: true }, mime: String, size: Number, sha256: String,
  storageKey: { type: String, required: true, select: false }, uploadedBy: ref('User'), resource: String, recordId: Schema.Types.ObjectId,
}, { timestamps: true }).index({ company: 1, resource: 1, recordId: 1 }));

export const AuditLog = defineModel('AuditLog', schemaOf({
  company: ref('Company', { required: true }), user: ref('User'), userName: String, action: { type: String, required: true }, resource: { type: String, required: true },
  recordId: Schema.Types.ObjectId, label: String, note: String, ip: String, changes: [{ _id: false, field: String, from: Schema.Types.Mixed, to: Schema.Types.Mixed }],
}, { timestamps: { createdAt: true, updatedAt: false } }).index({ company: 1, createdAt: -1 }).index({ company: 1, resource: 1, recordId: 1, createdAt: -1 }));

export const Notification = defineModel('Notification', schemaOf({
  company: ref('Company', { required: true }), user: ref('User', { required: true }), title: { type: String, required: true }, body: String,
  kind: { type: String, enum: ['info', 'approval', 'alert', 'reminder', 'message'], default: 'info' }, link: String, readAt: Date, dedupeKey: String,
}, { timestamps: true })
  .index({ user: 1, createdAt: -1 })
  .index({ user: 1, dedupeKey: 1 }, { unique: true, partialFilterExpression: { dedupeKey: { $type: 'string' } } })
  .index({ createdAt: 1 }, { expireAfterSeconds: 180 * 86400 }));

export const Comment = defineModel('Comment', schemaOf({
  company: ref('Company', { required: true }), resource: { type: String, required: true }, recordId: { type: Schema.Types.ObjectId, required: true },
  author: ref('User', { required: true }), body: { ...text({ maxlength: 4000 }), required: true },
}, { timestamps: true }).index({ company: 1, resource: 1, recordId: 1, createdAt: 1 }));

export const Channel = defineModel('Channel', schemaOf({
  company: ref('Company', { required: true }), name: reqText(80), kind: { type: String, enum: ['group', 'direct'], default: 'group' }, project: ref('Project'),
  members: [{ _id: false, user: ref('User', { required: true }), lastReadAt: { type: Date, default: () => new Date(0) } }],
  lastMessageAt: { type: Date, default: Date.now }, lastMessage: String, createdBy: ref('User'),
}, { timestamps: true }).index({ company: 1, 'members.user': 1, lastMessageAt: -1 }));

export const Message = defineModel('Message', schemaOf({
  company: ref('Company', { required: true }), channel: ref('Channel', { required: true }), author: ref('User', { required: true }), body: { ...text({ maxlength: 4000 }), required: true },
}, { timestamps: true }).index({ channel: 1, createdAt: -1 }));
