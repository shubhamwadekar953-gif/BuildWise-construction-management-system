import { Types } from 'mongoose';
import type { NextFunction, Request, RequestHandler, Response } from 'express';

export const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    fn(req, res, next).catch(next);
  };

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const sum = <T>(items: T[], pick: (i: T) => number) => round2(items.reduce((a, i) => a + (pick(i) || 0), 0));
export const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const DAY = 86_400_000;
export const addDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY);

/** Calendar dates are stored as UTC midnight so a "day" means the same thing on every server. */
export const utcDay = (d: Date | string = new Date()) => {
  const x = new Date(d);
  return new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate()));
};
export const daysBetween = (a: Date, b: Date) => Math.round((utcDay(b).getTime() - utcDay(a).getTime()) / DAY);
export const idOf = (v: any): string => String(v?._id ?? v ?? '');
export const humanize = (s: string) =>
  s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_.]/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
/** Aggregations do not cast ids, so filters shared with them must use real ObjectIds. */
export const oid = (v: string | undefined) => new Types.ObjectId(v);
