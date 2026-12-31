import { randomUUID } from 'crypto';
import type { Readable } from 'stream';
import sharp from 'sharp';
import { Types } from 'mongoose';
import { PHOTO_STAGES } from '../constants/enums';
import type { Actor, Paginated } from '../interfaces';
import { Project, ProjectPhoto } from '../models';
import { resourceByKey } from '../resources/registry';
import { emitChange } from '../sockets/hub';
import { AppError, badRequest, forbidden, notFound } from '../utils/errors';
import { idOf, oid, utcDay } from '../utils/helpers';
import { can, projectMatch } from './access.service';
import { audit } from './audit.service';
import { imageType } from './file.service';
import { load } from './resource.service';
import { copyKey, smallerCopy, storage } from './storage.service';

interface PhotoInput { stage?: string; caption?: string; takenOn?: Date; shared?: boolean; cover?: true; credit?: string }

/** A small file can unpack into an enormous picture, so the pixel count is limited too. */
const decode = (b: Buffer) => sharp(b, { limitInputPixels: 60_000_000 }).rotate();
const fit = (b: Buffer, side: number, quality: number) => decode(b).resize({ width: side, height: side, fit: 'inside', withoutEnlargement: true }).webp({ quality }).toBuffer({ resolveWithObject: true });

/** Whoever documents site work may add photos; clients never do. */
export const canAddPhotos = (actor: Actor) => actor.scope !== 'client' && ['projects:update', 'daily-reports:create', 'documents:create'].some((p) => can(actor, p));
const canManage = (actor: Actor, photo: any) => actor.scope !== 'client' && (can(actor, 'projects:update') || (canAddPhotos(actor) && idOf(photo.uploadedBy) === actor.userId));

const visible = async (actor: Actor, projectId?: string) => ({
  company: oid(actor.companyId), ...(await projectMatch(actor, projectId)),
  // Clients see what the team chose to share.
  ...(actor.scope === 'client' ? { shared: true } : {}),
});

export async function listPhotos(actor: Actor, q: { project?: string; stage?: string; page?: unknown; pageSize?: unknown }): Promise<Paginated<any> & { canAdd: boolean; stages: { stage: string; count: number }[] }> {
  if (q.project && !Types.ObjectId.isValid(q.project)) throw badRequest('Invalid project');
  if (q.stage && !PHOTO_STAGES.includes(q.stage)) throw badRequest('Unknown stage');
  const page = Math.max(1, Math.floor(Number(q.page) || 1));
  const pageSize = Math.min(60, Math.max(1, Math.floor(Number(q.pageSize) || 24)));
  const live = await Project.find({ company: actor.companyId, isDeleted: false } as any).distinct('_id');
  const base = { $and: [await visible(actor, q.project), { project: { $in: live } }] } as any;
  const filter = q.stage ? { ...base, stage: q.stage } : base;
  const [items, total, stages] = await Promise.all([
    ProjectPhoto.find(filter).populate('project', 'name code coverPhoto').populate('uploadedBy', 'name').sort({ takenOn: -1, _id: -1 }).skip((page - 1) * pageSize).limit(pageSize).lean() as Promise<any[]>,
    ProjectPhoto.countDocuments(filter),
    ProjectPhoto.aggregate([{ $match: base }, { $group: { _id: '$stage', count: { $sum: 1 } } }]),
  ]);
  return {
    items: items.map((p) => ({ ...p, project: { _id: p.project._id, name: p.project.name, code: p.project.code }, isCover: idOf(p.project.coverPhoto) === idOf(p), canManage: canManage(actor, p) })),
    total, page, pageSize, canAdd: canAddPhotos(actor), stages: PHOTO_STAGES.map((stage) => ({ stage, count: stages.find((s: any) => s._id === stage)?.count ?? 0 })).filter((s) => s.count),
  };
}

export async function addPhoto(actor: Actor, projectId: string, file: { buffer: Buffer } | undefined, input: PhotoInput) {
  if (!canAddPhotos(actor)) throw forbidden();
  const project = await load(resourceByKey('projects'), actor, projectId);
  if (!file?.buffer?.length) throw badRequest('Choose a photo to upload');
  if (!imageType(file.buffer)) throw new AppError(415, 'Use a JPG, PNG or WebP photo', 'UNSUPPORTED_FILE');
  let image, thumb;
  try { image = await fit(file.buffer, 2000, 80); thumb = await fit(file.buffer, 640, 74); } catch { throw new AppError(415, 'This photo is damaged or too large to read', 'UNSUPPORTED_FILE'); }
  const key = `${actor.companyId}/photos/${randomUUID()}`;
  const [imageKey, thumbKey] = [`${key}.webp`, `${key}-thumb.webp`];
  try {
    await storage.put(imageKey, image.data, 'image/webp');
    await storage.put(thumbKey, thumb.data, 'image/webp');
    const doc: any = await ProjectPhoto.create({
      company: actor.companyId, project: project._id, stage: input.stage, caption: input.caption, credit: input.credit, takenOn: input.takenOn ?? utcDay(), shared: input.shared ?? false,
      width: image.info.width, height: image.info.height, size: image.data.length, imageKey, thumbKey, uploadedBy: actor.userId,
    } as any);
    // The first photo becomes the cover, so a new project does not stay without a picture.
    await Project.updateOne({ _id: project._id, coverPhoto: null } as any, { coverPhoto: doc._id }, { timestamps: false });
    if (input.cover) await setCover(actor, doc);
    await audit(actor, 'add_photo', 'projects', { _id: project._id, label: `${project.code} · ${project.name}` }, { note: input.caption });
    emitChange(actor.companyId, idOf(project), 'photos', idOf(doc), 'created');
    const { imageKey: _i, thumbKey: _t, ...out } = doc.toObject();
    return out;
  } catch (e) {
    await Promise.all([imageKey, thumbKey].map((k) => storage.remove(k).catch(() => undefined)));
    throw e;
  }
}

async function setCover(actor: Actor, photo: any): Promise<void> {
  if (!can(actor, 'projects:update')) throw forbidden('Only people who can edit the project can change its cover');
  await Project.updateOne({ _id: photo.project, company: actor.companyId } as any, { coverPhoto: photo._id }, { timestamps: false });
}

async function find(actor: Actor, id: string, keys = ''): Promise<any> {
  const doc = Types.ObjectId.isValid(id) ? await ProjectPhoto.findOne({ $and: [await visible(actor), { _id: id }] } as any).select(keys) : null;
  if (!doc) throw notFound('Photo not found');
  return doc;
}

export async function updatePhoto(actor: Actor, id: string, input: PhotoInput) {
  const doc = await find(actor, id);
  if (!canManage(actor, doc)) throw forbidden();
  const { cover, stage, caption, takenOn, shared } = input;
  if (cover) await setCover(actor, doc);
  doc.set(Object.fromEntries(Object.entries({ stage, caption, takenOn, shared }).filter(([, v]) => v !== undefined)));
  await doc.save();
  emitChange(actor.companyId, idOf(doc.project), 'photos', idOf(doc), 'updated');
  return doc.toObject();
}

export async function removePhoto(actor: Actor, id: string): Promise<void> {
  const doc = await find(actor, id, '+imageKey +thumbKey');
  if (!canManage(actor, doc)) throw forbidden();
  await ProjectPhoto.deleteOne({ _id: doc._id });
  const next: any = await ProjectPhoto.findOne({ project: doc.project } as any).sort({ takenOn: -1 }).select('_id').lean();
  await Project.updateOne({ _id: doc.project, coverPhoto: doc._id } as any, next ? { coverPhoto: next._id } : { $unset: { coverPhoto: 1 } }, { timestamps: false });
  await audit(actor, 'remove_photo', 'projects', { _id: doc.project }, { note: doc.caption });
  await Promise.all([doc.imageKey, doc.thumbKey, copyKey(doc.imageKey, 'medium')].map((k: string) => storage.remove(k).catch(() => undefined)));
  emitChange(actor.companyId, idOf(doc.project), 'photos', id, 'deleted');
}

export type PhotoSize = 'image' | 'medium' | 'thumb';
/** Checks access first; the picture itself is only read when `open` is called. */
export async function openPhoto(actor: Actor, id: string, size: PhotoSize): Promise<{ open: () => Promise<Readable | Buffer> }> {
  const doc = await find(actor, id, '+imageKey +thumbKey');
  const stored = (key: string) => storage.get(key).catch(() => { throw notFound('The stored photo is missing'); });
  return { open: async () => size === 'medium' ? smallerCopy(copyKey(doc.imageKey, 'medium'), async () => (await fit(await bytes(await stored(doc.imageKey)), 1280, 76)).data) : stored(size === 'thumb' ? doc.thumbKey : doc.imageKey) };
}

async function bytes(stream: Readable): Promise<Buffer> {
  const parts: Buffer[] = [];
  for await (const c of stream) parts.push(c as Buffer);
  return Buffer.concat(parts);
}
export const previewOf = (storageKey: string, open: () => Promise<Readable>): Promise<Readable | Buffer> =>
  smallerCopy(copyKey(storageKey, 'preview'), async () => { const data = await bytes(await open()); try { return (await fit(data, 1000, 76)).data; } catch { throw notFound('This file has no preview'); } });
