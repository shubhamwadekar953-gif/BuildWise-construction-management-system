import { Router } from 'express';
import type { ResourceDefinition } from '../interfaces/resource';
import { auditController, companyController, roleController } from '../controllers/admin.controller';
import { authController } from '../controllers/auth.controller';
import { photoController as photos } from '../controllers/photo.controller';
import { operations as op } from '../controllers/operations.controller';
import { resourceController } from '../controllers/resource.controller';
import { authenticate, authLimiter, requirePermission as need, upload, validate } from '../middleware';
import { resources } from '../resources/registry';
import { schemas as s } from '../validators/schemas';

function resourceRouter(def: ResourceDefinition): Router {
  const r = Router();
  const c = resourceController(def);
  const methods = def.methods ?? ['create', 'update', 'delete'];
  r.get('/', c.list);
  r.get('/stats', c.stats);
  r.get('/export', c.export);
  r.get('/:id', c.get);
  if (methods.includes('create')) r.post('/', c.create);
  if (methods.includes('update')) r.patch('/:id', c.update);
  if (methods.includes('delete')) r.delete('/:id', c.remove);
  if (def.transitions) r.post('/:id/transitions/:name', c.transition);
  if (['invoices', 'purchases', 'work-orders', 'quotations'].includes(def.key)) r.get('/:id/pdf', c.pdf);
  if (['materials', 'equipment'].includes(def.key)) r.get('/:id/qr', c.qr);
  if (['documents', 'drawings'].includes(def.key)) {
    r.get('/:id/versions', c.versions);
    r.post('/:id/versions', validate(s.version), c.addVersion);
  }
  r.get('/:id/history', c.history);
  r.route('/:id/comments').get(c.comments).post(validate(s.comment), c.addComment);
  r.route('/:id/attachments').get(c.attachments).post(upload, c.attach);
  return r;
}

export function apiRouter(): Router {
  const r = Router();
  r.get('/health/live', op.live);
  r.get(['/health', '/health/ready'], op.ready);

  const auth = Router();
  auth.post('/login', authLimiter, validate(s.login), authController.login);
  auth.post('/refresh', authController.refresh);
  auth.post('/logout', authController.logout);
  auth.post('/forgot-password', authLimiter, validate(s.forgot), authController.forgot);
  auth.post('/reset-password', authLimiter, validate(s.reset), authController.reset);
  auth.get('/me', authenticate, authController.me);
  auth.patch('/me', authenticate, validate(s.profile), authController.updateProfile);
  auth.post('/change-password', authLimiter, authenticate, validate(s.changePassword), authController.changePassword);
  r.use('/auth', auth);

  r.use(authenticate);
  r.get('/dashboard', op.dashboard);
  r.get('/search', op.search);
  r.get('/approvals', op.approvals);
  r.get('/lookups/:resource', op.lookup);

  r.get('/notifications', op.notifications);
  r.post('/notifications/read-all', op.readAllNotifications);
  r.post('/notifications/:id/read', op.readNotification);

  r.post('/files', upload, op.upload);
  r.get('/files/:id', op.download);
  r.get('/files/:id/preview', op.preview);
  r.delete('/files/:id', op.removeFile);

  r.get('/company', need('settings:read'), companyController.mine);
  r.patch('/company', need('settings:update'), companyController.updateMine);
  r.use('/companies', companyController.guard);
  r.get('/companies', companyController.list);
  r.post('/companies', validate(s.company), companyController.create);
  r.patch('/companies/:id/status', companyController.setStatus);

  r.get('/roles/permissions', need('roles:read'), roleController.catalogue);
  // User managers need the role list to assign one.
  r.get('/roles', (req, res, next) => need(req.actor.permissions.includes('users:read') || req.actor.permissions.includes('users:*') ? 'users:read' : 'roles:read')(req, res, next), roleController.list);
  r.post('/roles', need('roles:create'), validate(s.role), roleController.create);
  r.put('/roles/:id', need('roles:update'), validate(s.role), roleController.update);
  r.delete('/roles/:id', need('roles:delete'), roleController.remove);
  r.get('/audit-logs', need('audit-logs:read'), auditController);

  r.post('/purchases/:id/receive', need('purchases:update'), validate(s.receive), op.receive);
  r.get('/attendance/muster', need('attendance:read'), op.musterSheet);
  r.post('/attendance/muster', need('attendance:create'), validate(s.muster), op.saveMuster);
  r.get('/attendance/clock', op.clockState);
  r.post('/attendance/clock', validate(s.clock), op.clock);
  r.get('/schedule/gantt', need('schedule:read'), op.gantt);
  r.get('/photos', need('projects:read'), photos.list);
  r.get('/photos/:id/:size(image|medium|thumb)', need('projects:read'), photos.open);
  r.patch('/photos/:id', need('projects:read'), validate(s.photo), photos.update);
  r.delete('/photos/:id', need('projects:read'), photos.remove);
  r.post('/projects/:id/photos', need('projects:read'), upload, validate(s.photo), photos.add);
  r.get('/projects/:id/financials', need('budgets:read'), op.financials);

  r.get('/reports', need('reports:read'), op.reportCatalogue);
  r.get('/reports/:key', need('reports:read'), op.report);
  r.get('/insights', need('reports:read'), op.insights);
  r.post('/insights/cost-estimate', need('reports:read'), validate(s.estimate), op.estimate);

  r.get('/channels', need('communication:read'), op.channels);
  r.post('/channels', need('communication:create'), validate(s.channel), op.createChannel);
  r.get('/channels/contacts', need('communication:read'), op.contacts);
  r.get('/channels/:id/messages', need('communication:read'), op.messages);
  r.post('/channels/:id/messages', need('communication:create'), validate(s.comment), op.sendMessage);
  r.post('/channels/:id/read', need('communication:read'), op.readChannel);

  for (const def of resources) r.use(`/${def.key}`, resourceRouter(def));
  return r;
}
