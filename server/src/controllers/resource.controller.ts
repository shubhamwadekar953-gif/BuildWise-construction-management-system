import QRCode from 'qrcode';
import { env } from '../config/env';
import type { ResourceDefinition } from '../interfaces/resource';
import { AuditLog, Comment } from '../models';
import { assertCan, subjectOf } from '../services/access.service';
import { documentPdf, exportList } from '../services/export.service';
import * as files from '../services/file.service';
import { notify } from '../services/notification.service';
import * as service from '../services/resource.service';
import { emitTo } from '../sockets/hub';
import { forbidden } from '../utils/errors';
import { asyncHandler, idOf } from '../utils/helpers';

/** HTTP adapter for one resource. Business rules live in the services. */
export const resourceController = (def: ResourceDefinition) => ({
  list: asyncHandler(async (req, res) => res.json(await service.list(def, req.actor, req.query))),
  stats: asyncHandler(async (req, res) => res.json(await service.stats(def, req.actor, req.query))),
  export: asyncHandler(async (req, res) => { assertCan(req.actor, `${subjectOf(def)}:read`); await exportList(res, def, req.actor, req.query); }),
  get: asyncHandler(async (req, res) => res.json(await service.get(def, req.actor, req.params['id']!))),
  create: asyncHandler(async (req, res) => res.status(201).json(await service.create(def, req.actor, req.body))),
  update: asyncHandler(async (req, res) => res.json(await service.update(def, req.actor, req.params['id']!, req.body))),
  remove: asyncHandler(async (req, res) => { await service.remove(def, req.actor, req.params['id']!); res.status(204).end(); }),
  transition: asyncHandler(async (req, res) => res.json(await service.transition(def, req.actor, req.params['id']!, req.params['name']!, req.body))),
  pdf: asyncHandler(async (req, res) => documentPdf(res, def, req.actor, req.params['id']!)),
  qr: asyncHandler(async (req, res) => {
    await service.get(def, req.actor, req.params['id']!);
    res.type('png').send(await QRCode.toBuffer(`${env.APP_URL}/${def.key}/${req.params['id']}`, { width: 320, margin: 2 }));
  }),

  history: asyncHandler(async (req, res) => {
    if (req.actor.scope === 'client') throw forbidden();
    assertCan(req.actor, `${subjectOf(def)}:read`);
    const doc = await service.load(def, req.actor, req.params['id']!);
    const hidden = new Set(service.hiddenFields(def, req.actor));
    const rows: any[] = await AuditLog.find({ company: req.actor.companyId, resource: def.key, recordId: doc._id } as any).select('-ip').sort({ createdAt: -1 }).limit(100).lean();
    res.json(rows.map((r) => ({ ...r, changes: (r.changes ?? []).filter((c: any) => !hidden.has(c.field)) })));
  }),

  comments: asyncHandler(async (req, res) => {
    if (req.actor.scope === 'client' && !files.CLIENT_CONVERSATIONS.includes(def.key)) throw forbidden();
    assertCan(req.actor, `${subjectOf(def)}:read`);
    await service.load(def, req.actor, req.params['id']!);
    res.json(await Comment.find({ company: req.actor.companyId, resource: def.key, recordId: req.params['id'] } as any).populate('author', 'name jobTitle').sort({ createdAt: 1 }).limit(200).lean());
  }),
  addComment: asyncHandler(async (req, res) => {
    const { actor } = req;
    if (actor.scope === 'client' && !files.CLIENT_CONVERSATIONS.includes(def.key)) throw forbidden();
    assertCan(actor, `${subjectOf(def)}:read`);
    const doc = await service.load(def, actor, req.params['id']!);
    const c: any = await Comment.create({ company: actor.companyId, resource: def.key, recordId: doc._id, author: actor.userId, body: req.body.body } as any);
    const watchers = [idOf(doc.createdBy), idOf(doc.assignee)].filter((u) => u && u !== actor.userId);
    await notify({ companyId: actor.companyId, userIds: watchers, kind: 'message', title: `${actor.name} commented on ${service.labelOf(def, doc)}`, body: req.body.body.slice(0, 160), link: `/${def.key}/${idOf(doc)}` });
    emitTo(`user:${idOf(doc.createdBy)}`, 'resource:changed', { resource: def.key, id: idOf(doc), action: 'comment' });
    res.status(201).json({ ...c.toObject(), author: { _id: actor.userId, name: actor.name } });
  }),

  attachments: asyncHandler(async (req, res) => res.json(await files.listAttachments(req.actor, def.key, req.params['id']!))),
  attach: asyncHandler(async (req, res) => res.status(201).json(await files.attach(req.actor, def.key, req.params['id']!, req.file))),
  versions: asyncHandler(async (req, res) => res.json(await files.listVersions(req.actor, def.key, req.params['id']!))),
  addVersion: asyncHandler(async (req, res) => res.status(201).json(await files.addVersion(req.actor, def.key, req.params['id']!, req.body))),
});
