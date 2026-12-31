import type { Request, Response } from 'express';
import type { Readable } from 'stream';
import * as photos from '../services/photo.service';
import { asyncHandler } from '../utils/helpers';

const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);
/**
 * Stored pictures never change, so the browser may keep them. "private" keeps shared caches out.
 * After the sign-in is renewed the browser asks again and names the copy it has; access was checked, so "not modified" is enough.
 */
export async function sendImage(req: Request, res: Response, tag: string, open: () => Promise<Readable | Buffer>): Promise<void> {
  res.setHeader('ETag', `"${tag}"`); res.setHeader('Cache-Control', 'private, max-age=86400'); res.vary('Authorization');
  if (req.fresh) { res.status(304).end(); return; }
  let picture: Readable | Buffer;
  try { picture = await open(); } catch (err) { res.removeHeader('ETag'); res.setHeader('Cache-Control', 'private, no-cache'); throw err; }
  res.setHeader('Content-Type', 'image/webp');
  if (Buffer.isBuffer(picture)) { res.send(picture); return; }
  picture.on('error', () => res.destroy());
  picture.pipe(res);
}

export const photoController = {
  list: asyncHandler(async (req, res) => res.json(await photos.listPhotos(req.actor, { project: str(req.query['project']), stage: str(req.query['stage']), page: req.query['page'], pageSize: req.query['pageSize'] }))),
  add: asyncHandler(async (req, res) => res.status(201).json(await photos.addPhoto(req.actor, req.params['id']!, req.file, req.body))),
  update: asyncHandler(async (req, res) => res.json(await photos.updatePhoto(req.actor, req.params['id']!, req.body))),
  remove: asyncHandler(async (req, res) => { await photos.removePhoto(req.actor, req.params['id']!); res.status(204).end(); }),
  open: asyncHandler(async (req, res) => {
    const [id, size] = [req.params['id']!, req.params['size'] as photos.PhotoSize];
    const { open } = await photos.openPhoto(req.actor, id, size);
    await sendImage(req, res, `${id}-${size}`, open);
  }),
};
