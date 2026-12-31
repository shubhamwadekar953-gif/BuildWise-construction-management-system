import { createHash, randomUUID } from 'crypto';
import path from 'path';
import type { Actor } from '../interfaces';
import { inTransaction } from '../config/database';
import { FileAsset } from '../models';
import { resourceByKey } from '../resources/registry';
import { AppError, badRequest, conflict, forbidden, notFound } from '../utils/errors';
import { DAY, idOf } from '../utils/helpers';
import { assertCan, subjectOf } from './access.service';
import { audit } from './audit.service';
import { labelOf, load } from './resource.service';
import { copyKey, storage } from './storage.service';

const starts = (...bytes: number[]) => (b: Buffer) => bytes.every((x, i) => b[i] === x);
const zip = starts(0x50, 0x4b);
/** Extension allow-list with the signature each type must carry. The client's MIME type is never trusted. */
const TYPES: Record<string, { mime: string; test: (b: Buffer) => boolean }> = {
  pdf: { mime: 'application/pdf', test: (b) => b.subarray(0, 1024).includes('%PDF-') },
  png: { mime: 'image/png', test: starts(0x89, 0x50, 0x4e, 0x47) },
  jpg: { mime: 'image/jpeg', test: starts(0xff, 0xd8, 0xff) },
  jpeg: { mime: 'image/jpeg', test: starts(0xff, 0xd8, 0xff) },
  webp: { mime: 'image/webp', test: (b) => b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' },
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', test: zip },
  xlsx: { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', test: zip },
  pptx: { mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', test: zip },
  dwg: { mime: 'application/acad', test: (b) => b.toString('latin1', 0, 2) === 'AC' },
  dxf: { mime: 'application/dxf', test: (b) => !b.subarray(0, 4096).includes(0) },
  txt: { mime: 'text/plain', test: (b) => !b.subarray(0, 4096).includes(0) },
  csv: { mime: 'text/csv', test: (b) => !b.subarray(0, 4096).includes(0) },
};
export const imageType = (b: Buffer): boolean => ['png', 'jpg', 'webp'].some((t) => TYPES[t]!.test(b));
/** Record types whose files and comments a client login may use. */
export const CLIENT_CONVERSATIONS = ['complaints', 'support'];

export async function saveUpload(actor: Actor, file: Express.Multer.File | undefined) {
  if (!file?.size) throw badRequest('Choose a file to upload');
  const name = path.basename(Buffer.from(file.originalname, 'latin1').toString('utf8')).replace(/[\x00-\x1f<>:"/\\|?*]/g, '_').slice(-150);
  const ext = path.extname(name).slice(1).toLowerCase();
  const type = TYPES[ext];
  if (!type || !type.test(file.buffer)) throw new AppError(415, `This file type is not supported. Allowed: ${Object.keys(TYPES).join(', ')}`, 'UNSUPPORTED_FILE');
  const storageKey = `${actor.companyId}/${new Date().toISOString().slice(0, 7)}/${randomUUID()}.${ext}`;
  await storage.put(storageKey, file.buffer, type.mime);
  const doc = await FileAsset.create({ company: actor.companyId, name, mime: type.mime, size: file.size, sha256: createHash('sha256').update(file.buffer).digest('hex'), storageKey, uploadedBy: actor.userId } as any);
  const { storageKey: _hidden, ...out } = (doc as any).toObject();
  return out;
}

/** Files chosen in a form that was never saved. Called daily; nobody can open them any more. */
export async function removeAbandonedUploads(now = new Date()): Promise<number> {
  const filter = { recordId: null, resource: null, createdAt: { $lt: new Date(now.getTime() - 2 * DAY) } } as any;
  let removed = 0;
  // Deleting with the same condition keeps a file that is being attached at this moment.
  for (let file: any; (file = await FileAsset.findOneAndDelete(filter).select('+storageKey').lean()); removed++) await Promise.all([file.storageKey, copyKey(file.storageKey, 'preview')].map((k) => storage.remove(k)));
  return removed;
}

/** Links an upload to a record. Only the uploader can attach a file, and only once. */
export async function claimFile(fileId: unknown, resource: string, recordId: unknown, actor: Actor): Promise<void> {
  const r = await FileAsset.updateOne({ _id: fileId, company: actor.companyId, uploadedBy: actor.userId, recordId: null } as any, { resource, recordId });
  if (!r.matchedCount) throw conflict('Upload the file again before attaching it');
}

async function parent(actor: Actor, resource: string, recordId: string, action: 'read' | 'update' | 'create') {
  const def = resourceByKey(resource);
  assertCan(actor, `${subjectOf(def)}:${action}`);
  return { def, doc: await load(def, actor, recordId) };
}
const assertClientMayUse = (actor: Actor, resource: string, extra: string[] = []) => {
  if (actor.scope === 'client' && ![...CLIENT_CONVERSATIONS, ...extra].includes(resource)) throw forbidden();
};

export async function listAttachments(actor: Actor, resource: string, recordId: string) {
  assertClientMayUse(actor, resource);
  await parent(actor, resource, recordId, 'read');
  return FileAsset.find({ company: actor.companyId, resource, recordId } as any).populate('uploadedBy', 'name').sort({ createdAt: -1 }).lean();
}

export async function attach(actor: Actor, resource: string, recordId: string, file: Express.Multer.File | undefined) {
  assertClientMayUse(actor, resource);
  if (['documents', 'drawings'].includes(resource)) throw badRequest('Upload a new version instead');
  const { def, doc } = await parent(actor, resource, recordId, actor.scope === 'client' ? 'create' : 'update');
  const asset = await saveUpload(actor, file);
  await claimFile(asset._id, resource, recordId, actor);
  await audit(actor, 'attach', resource, { _id: doc._id, label: labelOf(def, doc) }, { note: asset.name });
  return { ...asset, resource, recordId };
}

/** Checks access first; the content is only read when `open` is called. */
export async function openFile(actor: Actor, id: string) {
  const file: any = await FileAsset.findOne({ _id: id, company: actor.companyId } as any).select('+storageKey').lean();
  if (!file) throw notFound('File not found');
  if (file.resource) {
    assertClientMayUse(actor, file.resource, ['documents']);
    await parent(actor, file.resource, idOf(file.recordId), 'read');
  } else if (idOf(file.uploadedBy) !== actor.userId) throw notFound('File not found');
  return { file, open: () => storage.get(file.storageKey).catch(() => { throw notFound('The stored file is missing'); }) };
}

export async function removeAttachment(actor: Actor, id: string): Promise<void> {
  const file: any = await FileAsset.findOne({ _id: id, company: actor.companyId } as any).select('+storageKey').lean();
  if (!file?.resource || ['documents', 'drawings'].includes(file.resource)) throw notFound('Attachment not found');
  assertClientMayUse(actor, file.resource);
  if (idOf(file.uploadedBy) !== actor.userId) await parent(actor, file.resource, idOf(file.recordId), 'update');
  else await parent(actor, file.resource, idOf(file.recordId), 'read');
  await FileAsset.deleteOne({ _id: file._id });
  await audit(actor, 'detach', file.resource, { _id: file.recordId }, { note: file.name });
  await Promise.all([file.storageKey, copyKey(file.storageKey, 'preview')].map((k) => storage.remove(k)));
}

/** Adds a revision to a document or drawing. A revised drawing must be reviewed again. */
export async function addVersion(actor: Actor, resource: string, recordId: string, input: { file: string; label: string; note?: string }) {
  if (!['documents', 'drawings'].includes(resource)) throw notFound();
  return inTransaction(async () => {
    const { def, doc } = await parent(actor, resource, recordId, 'update');
    if (doc.versions.some((v: any) => v.label === input.label)) throw conflict(`Version ${input.label} already exists`);
    if (doc.status === 'superseded') throw conflict('This drawing is superseded');
    await claimFile(input.file, resource, recordId, actor);
    doc.versions.push({ ...input, uploadedBy: actor.userId, uploadedAt: new Date() });
    doc.file = input.file;
    if (resource === 'drawings') { doc.revision = input.label; doc.status = 'draft'; } else doc.version += 1;
    doc.updatedBy = actor.userId;
    await doc.save();
    await audit(actor, 'new_version', resource, { _id: doc._id, label: labelOf(def, doc) }, { note: `${input.label}${input.note ? `: ${input.note}` : ''}` });
    return doc.toObject();
  });
}

export async function listVersions(actor: Actor, resource: string, recordId: string) {
  if (!['documents', 'drawings'].includes(resource)) throw notFound();
  const { doc } = await parent(actor, resource, recordId, 'read');
  await doc.populate([{ path: 'versions.file', select: 'name mime size' }, { path: 'versions.uploadedBy', select: 'name' }]);
  return doc.toObject().versions.reverse();
}
