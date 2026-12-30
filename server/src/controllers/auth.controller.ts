import type { Request, Response } from 'express';
import { env } from '../config/env';
import { Company, User } from '../models';
import * as auth from '../services/auth.service';
import { AppError } from '../utils/errors';
import { asyncHandler } from '../utils/helpers';

const COOKIE = 'bw_refresh';
const options = { httpOnly: true, sameSite: 'strict' as const, secure: env.COOKIE_SECURE, path: '/api/v1/auth' };
const meta = (req: Request) => ({ ip: req.ip, userAgent: req.header('user-agent') });
/** The refresh token only ever travels in an httpOnly cookie; the SPA keeps the access token in memory. */
const reply = (res: Response, s: { accessToken: string; refreshToken: string }) => {
  res.cookie(COOKIE, s.refreshToken, { ...options, maxAge: env.REFRESH_TOKEN_TTL_DAYS * 86_400_000 });
  res.json({ accessToken: s.accessToken });
};

export const authController = {
  login: asyncHandler(async (req, res) => reply(res, await auth.login(req.body.email, req.body.password, meta(req)))),
  refresh: asyncHandler(async (req, res) => {
    try { reply(res, await auth.refresh(req.cookies[COOKIE], meta(req))); } catch (err) {
      // Only a refused session ends it. A database outage must not sign everyone out.
      if (err instanceof AppError && [401, 403].includes(err.status)) res.clearCookie(COOKIE, options);
      throw err;
    }
  }),
  logout: asyncHandler(async (req, res) => { await auth.logout(req.cookies[COOKIE]); res.clearCookie(COOKIE, options); res.status(204).end(); }),
  forgot: asyncHandler(async (req, res) => { await auth.forgotPassword(req.body.email); res.status(204).end(); }),
  reset: asyncHandler(async (req, res) => { await auth.resetPassword(req.body.token, req.body.password); res.status(204).end(); }),
  changePassword: asyncHandler(async (req, res) => reply(res, await auth.changePassword(req.actor, req.body.currentPassword, req.body.newPassword, meta(req)))),
  me: asyncHandler(async (req, res) => {
    const { actor } = req;
    const [user, company]: any[] = await Promise.all([User.findById(actor.userId).select('name email phone jobTitle emailNotifications lastLoginAt').lean(), Company.findById(actor.companyId).select('name currency settings').lean()]);
    res.json({ ...user, role: { key: actor.roleKey, name: actor.roleName, scope: actor.scope, dashboard: actor.dashboard }, permissions: actor.permissions, clientId: actor.clientId, isSuperAdmin: actor.isSuperAdmin, socketUrl: env.SOCKET_URL, homeCompanyId: actor.homeCompanyId, company });
  }),
  updateProfile: asyncHandler(async (req, res) => {
    const user = await User.findById(req.actor.userId);
    user.set(req.body);
    await user.save();
    res.json({ name: user.name, phone: user.phone, jobTitle: user.jobTitle, emailNotifications: user.emailNotifications });
  }),
};
