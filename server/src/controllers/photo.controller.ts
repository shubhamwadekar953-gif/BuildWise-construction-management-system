import type { Response } from 'express';
import * as photos from '../services/photo.service';
import { asyncHandler } from '../utils/helpers';

const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);
/** Stored pictures never change, so the browser may keep them. "private" keeps shared caches out. */
const imageHeaders = (res: Response) => { res.setHeader('Content-Type', 'image/webp'); res.setHeader('Cache-Control', 'private, max-age=86400'); res.vary('Authorization'); };
export const sendImage = (res: Response, data: Buffer) => { imageHeaders(res); res.send(data); };

export const photoController = {
  list: asyncHandler(async (req, res) => res.json(await photos.listPhotos(req.actor, { project: str(req.query['project']), stage: str(req.query['stage']), page: req.query['page'], pageSize: req.query['pageSize'] }))),
  add: asyncHandler(async (req, res) => res.status(201).json(await photos.addPhoto(req.actor, req.params['id']!, req.file, req.body))),
  update: asyncHandler(async (req, res) => res.json(await photos.updatePhoto(req.actor, req.params['id']!, req.body))),
  remove: asyncHandler(async (req, res) => { await photos.removePhoto(req.actor, req.params['id']!); res.status(204).end(); }),
  open: asyncHandler(async (req, res) => {
    const stream = await photos.openPhoto(req.actor, req.params['id']!, req.params['size'] as 'image' | 'thumb');
    imageHeaders(res);
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  }),
};
