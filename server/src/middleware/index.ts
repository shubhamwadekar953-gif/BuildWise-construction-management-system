import type { ErrorRequestHandler, Request, RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import multer from 'multer';
import { z } from 'zod';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { assertCan } from '../services/access.service';
import { actorFor, verifyAccessToken } from '../services/auth.service';
import { AppError, unauthorized } from '../utils/errors';
import { asyncHandler, humanize } from '../utils/helpers';

export const authenticate = asyncHandler(async (req, _res, next) => {
  const [scheme, token] = (req.headers.authorization ?? '').split(' ');
  if (scheme !== 'Bearer' || !token) throw unauthorized();
  req.actor = await actorFor(verifyAccessToken(token), { ip: req.ip, companyId: req.header('x-company-id') });
  next();
});

export const requirePermission = (permission: string): RequestHandler => (req, _res, next) => { assertCan(req.actor, permission); next(); };

export const validate = (schema: z.ZodType): RequestHandler => (req, _res, next) => { req.body = schema.parse(req.body); next(); };

/** Signed-in people are counted one by one: a whole site office often shares one IP address. */
function userOrIp(req: Request): string {
  try { return `user:${verifyAccessToken((req.header('authorization') ?? '').replace(/^Bearer /, '')).sub}`; } catch { return `ip:${req.ip}`; }
}
const limiter = (windowMs: number, limit: number, message: string, keyGenerator?: (req: Request) => string) =>
  rateLimit({ windowMs, limit, ...(keyGenerator ? { keyGenerator } : {}), standardHeaders: 'draft-7', legacyHeaders: false, skip: () => env.NODE_ENV === 'test', handler: (_q, _s, next) => next(new AppError(429, message, 'RATE_LIMITED')) });
export const apiLimiter = limiter(60_000, env.RATE_LIMIT_PER_MIN, 'Too many requests. Wait a moment and try again.', userOrIp);
export const authLimiter = limiter(15 * 60_000, env.AUTH_RATE_LIMIT_PER_15MIN, 'Too many attempts. Try again in a few minutes.');

export const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: 1, fields: 5 } }).single('file');

export const notFoundHandler: RequestHandler = (_req, _res, next) => next(new AppError(404, 'Endpoint not found', 'NOT_FOUND'));

/** Mongoose's own messages name code paths and echo the value; people get a plain sentence. */
function fieldMessage(e: any): string {
  const label = humanize(String(e.path).split('.').pop()!);
  const limit = e.properties?.[e.kind];
  const text = String(e.message);
  if (e.name === 'CastError') return `${label} is not valid`;
  if (e.kind === 'enum' && /enum value/.test(text)) return `${label} is not one of the allowed values`;
  if (!/^Path /.test(text)) return text; // written for people in the schema
  switch (e.kind) {
    case 'required': return `${label} is required`;
    case 'maxlength': return `${label} can have at most ${limit} characters`;
    case 'minlength': return `${label} needs at least ${limit} characters`;
    case 'max': return `${label} can be at most ${limit}`;
    case 'min': return `${label} must be at least ${limit}`;
    default: return `${label} is not valid`;
  }
}

/** Maps library errors onto the API's error contract. */
export function toAppError(err: any): AppError {
  if (err instanceof AppError) return err;
  if (err instanceof z.ZodError) return new AppError(422, 'Please correct the highlighted fields', 'VALIDATION_ERROR', err.issues.map((i) => ({ field: i.path.join('.'), message: i.message })));
  if (err?.name === 'ValidationError' && err.errors) {
    const errors = Object.values<any>(err.errors)
      .filter((e) => e.name !== 'ValidationError')
      .map((e) => ({ field: e.path, message: fieldMessage(e) }));
    return new AppError(422, 'Please correct the highlighted fields', 'VALIDATION_ERROR', errors);
  }
  if (err?.name === 'CastError') return new AppError(400, `Invalid value for ${err.path}`, 'BAD_REQUEST');
  if (err?.name === 'VersionError') return new AppError(409, 'This record was changed by someone else. Reload and try again.', 'CONFLICT');
  if (err?.code === 11000) {
    const fields = Object.keys(err.keyPattern ?? {}).filter((k) => !['company', 'isDeleted'].includes(k));
    const names = fields.map((f) => humanize(f).toLowerCase()).join(' and ') || 'record';
    return new AppError(409, `A record with this ${names} already exists`, 'DUPLICATE', [{ field: fields.pop() ?? 'record', message: 'Already in use' }]);
  }
  if (err instanceof multer.MulterError) return new AppError(err.code === 'LIMIT_FILE_SIZE' ? 413 : 400, err.code === 'LIMIT_FILE_SIZE' ? `Files can be at most ${env.MAX_UPLOAD_MB} MB` : 'Upload one file in the "file" field', 'UPLOAD_ERROR');
  if (err?.type === 'entity.parse.failed') return new AppError(400, 'Malformed JSON body', 'BAD_REQUEST');
  if (err?.type === 'entity.too.large') return new AppError(413, 'Request is too large', 'TOO_LARGE');
  return new AppError(500, 'Something went wrong on our side. Try again.', 'INTERNAL');
}

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  const e = toAppError(err);
  if (e.status >= 500) logger.error({ err, requestId: req.id, path: req.path, method: req.method }, 'request failed');
  if (res.headersSent) { res.destroy(); return; }
  res.status(e.status).json({ code: e.code, message: e.message, ...(e.errors ? { errors: e.errors } : {}) });
};
