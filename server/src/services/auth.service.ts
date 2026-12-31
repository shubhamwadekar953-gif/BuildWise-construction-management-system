import bcrypt from 'bcryptjs';
import { createHash, randomBytes, randomUUID } from 'crypto';
import jwt from 'jsonwebtoken';
import { Types } from 'mongoose';
import { env } from '../config/env';
import { SUPER_ADMIN } from '../constants/permissions';
import type { Actor } from '../interfaces';
import { Company, RefreshToken, Role, User } from '../models';
import { AppError, forbidden, invalid, unauthorized } from '../utils/errors';
import { DAY, idOf } from '../utils/helpers';
import { assertStrongPassword } from '../validators/password';
import { audit } from './audit.service';
import { sendMail } from './mail.service';

const sha = (v: string) => createHash('sha256').update(v).digest('hex');
const MAX_FAILURES = 5;
const LOCK_MS = 15 * 60_000;
/** Two tabs may refresh at the same moment; within this window a rotated token is not treated as stolen. */
const ROTATION_GRACE_MS = 15_000;
const DUMMY_HASH = bcrypt.hashSync(randomUUID(), env.BCRYPT_COST);

interface Meta { ip?: string; userAgent?: string }
interface AccessClaims { sub: string; iat: number }

export const signAccessToken = (userId: string) => jwt.sign({}, env.JWT_ACCESS_SECRET, { subject: userId, expiresIn: env.ACCESS_TOKEN_TTL_MIN * 60, algorithm: 'HS256' });
export function verifyAccessToken(token: string): AccessClaims {
  try {
    return jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ['HS256'] }) as unknown as AccessClaims;
  } catch {
    throw unauthorized('Your session has expired');
  }
}

/** Reads the account on every request so role changes and deactivation apply immediately. */
export async function actorFor(claims: AccessClaims, meta: { ip?: string; companyId?: string } = {}): Promise<Actor> {
  // This runs before every request, so account, role and company come back in one round trip.
  const [user]: any[] = Types.ObjectId.isValid(claims.sub) ? await User.aggregate([
    { $match: { _id: new Types.ObjectId(claims.sub), isDeleted: false } },
    { $project: { name: 1, email: 1, company: 1, client: 1, role: 1, isActive: 1, passwordChangedAt: 1 } },
    { $lookup: { from: Role.collection.name, localField: 'role', foreignField: '_id', as: 'role' } }, { $set: { role: { $first: '$role' } } },
    { $lookup: { from: Company.collection.name, localField: 'company', foreignField: '_id', as: 'home', pipeline: [{ $project: { status: 1 } }] } }, { $set: { home: { $first: '$home' } } },
  ]) : [];
  if (!user || !user.isActive || !user.role) throw unauthorized('This account is no longer active');
  if (user.passwordChangedAt && claims.iat * 1000 < user.passwordChangedAt.getTime() - 1000) throw unauthorized('Your session has expired');
  const isSuperAdmin = user.role.key === SUPER_ADMIN;
  let companyId = idOf(user.company);
  if (isSuperAdmin && meta.companyId && Types.ObjectId.isValid(meta.companyId)) companyId = meta.companyId;
  const company: any = companyId === idOf(user.company) ? user.home : await Company.findById(companyId).select('status').lean();
  if (!company) throw unauthorized();
  if (company.status !== 'active' && !isSuperAdmin) throw forbidden('This company account is suspended');
  return {
    userId: idOf(user), name: user.name, email: user.email, companyId, homeCompanyId: idOf(user.company), roleKey: user.role.key, roleName: user.role.name,
    permissions: user.role.permissions, scope: user.role.scope, dashboard: user.role.dashboard, clientId: user.client ? idOf(user.client) : undefined, isSuperAdmin, ip: meta.ip,
  };
}

async function issueRefresh(userId: string, family: string, meta: Meta): Promise<string> {
  const token = randomBytes(48).toString('base64url');
  await RefreshToken.create({ user: userId, family, tokenHash: sha(token), expiresAt: new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * DAY), ip: meta.ip, userAgent: meta.userAgent?.slice(0, 300) } as any);
  return token;
}
const session = async (userId: string, refreshToken: string) => ({ accessToken: signAccessToken(userId), refreshToken });

export async function login(email: string, password: string, meta: Meta) {
  const user: any = await User.findOne({ email, isDeleted: false } as any).select('+password +failedLogins +lockUntil');
  // Always run one comparison so timing does not reveal whether the account exists.
  const ok = await bcrypt.compare(password, user?.password ?? DUMMY_HASH);
  if (user?.lockUntil && user.lockUntil > new Date()) throw new AppError(423, 'Too many failed attempts. Try again in 15 minutes.', 'LOCKED');
  if (!user || !ok || !user.isActive) {
    if (user && !ok) {
      const failures = (user.failedLogins ?? 0) + 1;
      await User.updateOne({ _id: user._id }, failures >= MAX_FAILURES ? { failedLogins: 0, lockUntil: new Date(Date.now() + LOCK_MS) } : { failedLogins: failures });
    }
    throw new AppError(401, 'E-mail or password is incorrect', 'INVALID_CREDENTIALS');
  }
  await User.updateOne({ _id: user._id }, { failedLogins: 0, $unset: { lockUntil: 1 }, lastLoginAt: new Date() });
  const id = idOf(user);
  const actor = await actorFor({ sub: id, iat: Math.floor(Date.now() / 1000) + 1 }, meta);
  await audit(actor, 'login', 'auth', { _id: user._id, label: user.name });
  return session(id, await issueRefresh(id, randomUUID(), meta));
}

export async function refresh(token: string | undefined, meta: Meta) {
  if (!token) throw unauthorized();
  const now = new Date();
  // Atomic claim: only one request can rotate a given token.
  const claimed: any = await RefreshToken.findOneAndUpdate({ tokenHash: sha(token), rotatedAt: null, revokedAt: null, expiresAt: { $gt: now } } as any, { rotatedAt: now });
  let record = claimed;
  if (!record) {
    record = await RefreshToken.findOne({ tokenHash: sha(token) }).lean();
    if (!record || record.revokedAt || record.expiresAt <= now) throw unauthorized('Your session has expired');
    if (now.getTime() - record.rotatedAt.getTime() > ROTATION_GRACE_MS) {
      await RefreshToken.updateMany({ family: record.family, revokedAt: null } as any, { revokedAt: now });
      throw unauthorized('This session was closed for security reasons. Sign in again.');
    }
  }
  const id = idOf(record.user);
  await actorFor({ sub: id, iat: Math.floor(Date.now() / 1000) + 1 }, meta);
  return session(id, await issueRefresh(id, record.family, meta));
}

export async function logout(token: string | undefined): Promise<void> {
  const record: any = token ? await RefreshToken.findOne({ tokenHash: sha(token) }).lean() : null;
  if (record) await RefreshToken.updateMany({ family: record.family, revokedAt: null } as any, { revokedAt: new Date() });
}

const revokeAll = (user: unknown) => RefreshToken.updateMany({ user, revokedAt: null } as any, { revokedAt: new Date() });

export async function changePassword(actor: Actor, current: string, next: string, meta: Meta) {
  const user: any = await User.findById(actor.userId).select('+password');
  if (!(await bcrypt.compare(current, user.password))) throw invalid([{ field: 'currentPassword', message: 'Current password is incorrect' }]);
  assertStrongPassword(next, 'newPassword');
  await User.updateOne({ _id: user._id }, { password: await bcrypt.hash(next, env.BCRYPT_COST), passwordChangedAt: new Date() });
  await revokeAll(user._id);
  await audit(actor, 'change_password', 'auth', { _id: user._id, label: user.name });
  return session(actor.userId, await issueRefresh(actor.userId, randomUUID(), meta));
}

/** Always succeeds from the caller's perspective so accounts cannot be enumerated. */
export async function forgotPassword(email: string): Promise<void> {
  const user: any = await User.findOne({ email, isActive: true, isDeleted: false } as any);
  if (!user) return;
  const token = randomBytes(32).toString('hex');
  await User.updateOne({ _id: user._id }, { resetTokenHash: sha(token), resetTokenExpires: new Date(Date.now() + 30 * 60_000) });
  // Kept in the URL fragment so the token never reaches server logs or Referer headers.
  sendMail(user.email, 'Reset your BuildWise password', 'Use the button below within 30 minutes to choose a new password. If you did not ask for this, ignore this message.', { url: `${env.APP_URL}/auth/reset-password#${token}`, label: 'Choose a new password' });
}

export async function resetPassword(token: string, password: string): Promise<void> {
  assertStrongPassword(password);
  const user: any = await User.findOneAndUpdate(
    { resetTokenHash: sha(token), resetTokenExpires: { $gt: new Date() }, isActive: true, isDeleted: false } as any,
    { $unset: { resetTokenHash: 1, resetTokenExpires: 1, lockUntil: 1 }, failedLogins: 0, password: await bcrypt.hash(password, env.BCRYPT_COST), passwordChangedAt: new Date() },
  );
  if (!user) throw new AppError(400, 'This reset link is invalid or has expired', 'INVALID_TOKEN');
  await revokeAll(user._id);
}
