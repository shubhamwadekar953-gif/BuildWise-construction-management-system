import assert from 'node:assert/strict';
import { createHash } from 'crypto';
import { after, before, mock, test } from 'node:test';
import { app, must, PASSWORD, request, start, stop, tenant } from './helpers';
import { RefreshToken, Role, User } from '../src/models';

before(start); after(stop);
const login = (email: string, password = PASSWORD) => request(app).post('/api/v1/auth/login').send({ email, password });
const cookie = (r: any) => String(r.headers['set-cookie'][0]).split(';')[0]!;

test('login returns an access token and keeps the refresh token in an httpOnly cookie', async () => {
  const t = await tenant();
  const r = await login(t.adminEmail);
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(r.body), ['accessToken']);
  assert.match(r.headers['set-cookie']![0]!, /HttpOnly; SameSite=Strict/);
  const me = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${r.body.accessToken}`);
  assert.equal(me.body.email, t.adminEmail);
  assert.equal(JSON.stringify(me.body).includes('$2'), false, 'no password hash');
});

test('requests without a valid token are rejected', async () => {
  assert.equal((await request(app).get('/api/v1/projects')).status, 401);
  assert.equal((await request(app).get('/api/v1/projects').set('Authorization', 'Bearer nonsense')).status, 401);
});

test('account locks after five failures, even for the right password', async () => {
  const t = await tenant();
  for (let i = 0; i < 5; i++) assert.equal((await login(t.adminEmail, 'wrong')).status, 401);
  assert.equal((await login(t.adminEmail)).status, 423);
});

test('operators in login fields are rejected', async () => {
  const r = await request(app).post('/api/v1/auth/login').send({ email: { $ne: null }, password: { $ne: null } });
  assert.equal(r.status, 422);
});

test('refresh rotates; replaying an old token after the grace window kills the session', async () => {
  const t = await tenant();
  const c1 = cookie(await login(t.adminEmail));
  const refresh = (c: string) => request(app).post('/api/v1/auth/refresh').set('Cookie', c);
  const r1 = await refresh(c1);
  assert.equal(r1.status, 200);
  const c2 = cookie(r1);
  assert.notEqual(c1, c2);
  assert.equal((await refresh(c1)).status, 200, 'parallel tab inside grace window');
  await RefreshToken.updateMany({ rotatedAt: { $ne: null } } as any, { rotatedAt: new Date(Date.now() - 60_000) });
  assert.equal((await refresh(c1)).status, 401, 'replay detected');
  assert.equal((await refresh(c2)).status, 401, 'whole family revoked');
});

test('logout revokes the refresh token', async () => {
  const t = await tenant();
  const c = cookie(await login(t.adminEmail));
  assert.equal((await request(app).post('/api/v1/auth/logout').set('Cookie', c)).status, 204);
  assert.equal((await request(app).post('/api/v1/auth/refresh').set('Cookie', c)).status, 401);
});

test('users cannot grant or manage access beyond their own', async () => {
  const t = await tenant();
  const adminRole: any = await Role.findOne({ company: t.id, key: 'admin' });
  const custom = await must(t.admin.post('/roles', { name: 'HR lead', permissions: ['users:*', 'roles:*', 'employees:read'], scope: 'all', dashboard: 'admin' }));
  const hr = await t.user('hr_lead');
  const mk = (role: unknown, email: string) => hr.post('/users', { name: 'X', email, password: PASSWORD, role });
  assert.equal((await mk(adminRole._id, 'a1@t.example')).status, 403);
  assert.equal((await mk(custom._id, 'a2@t.example')).status, 201);
  assert.equal((await hr.patch(`/users/${t.admin.id}`, { password: 'Taken-Over-99x' })).status, 403, 'cannot reset an admin password');
  assert.equal((await hr.put(`/roles/${custom._id}`, { name: 'HR lead', permissions: ['*'], scope: 'all', dashboard: 'admin' })).status, 403);
  assert.equal((await hr.patch(`/users/${hr.id}`, { role: adminRole._id })).status, 409, 'own role is locked');
});

test('passwords are validated, hashed and never returned', async () => {
  const t = await tenant();
  const role: any = await Role.findOne({ company: t.id, key: 'site_engineer' });
  assert.equal((await t.admin.post('/users', { name: 'X', email: 'weak@t.example', password: 'short', role: role._id })).status, 422);
  const u = await must(t.admin.post('/users', { name: 'X', email: 'ok@t.example', password: PASSWORD, role: role._id }));
  assert.equal('password' in u, false);
  assert.match((await User.findById(u._id).select('+password')).password, /^\$2/);
  // Editing other fields must not disturb the stored password.
  await must(t.admin.patch(`/users/${u._id}`, { name: 'Y', password: '' }), 200);
  assert.equal((await login('ok@t.example')).status, 200);
  assert.equal((await t.admin.get('/users?password=x')).status, 200, 'secret filters are ignored');
  assert.equal((await t.admin.get('/users?sort=password')).status, 400);
});

test('deactivation takes effect on the next request', async () => {
  const t = await tenant();
  const e = await t.user('site_engineer');
  assert.equal((await e.get('/projects')).status, 200);
  await must(t.admin.patch(`/users/${e.id}`, { isActive: false }), 200);
  assert.equal((await e.get('/projects')).status, 401);
});

test('a database outage during renewal does not end the session', async () => {
  const t = await tenant();
  const c = cookie(await login(t.adminEmail));
  const refresh = (value: string) => request(app).post('/api/v1/auth/refresh').set('Cookie', value);
  const outage = mock.method(RefreshToken, 'findOneAndUpdate', () => { throw new Error('database unreachable'); });
  const failed = await refresh(c);
  outage.mock.restore();
  assert.equal(failed.status, 500);
  assert.equal(failed.headers['set-cookie'], undefined, 'the cookie stays');
  assert.equal((await refresh(c)).status, 200, 'the same session continues');
  const refused = await refresh('bw_refresh=unknown');
  assert.equal(refused.status, 401);
  assert.match(refused.headers['set-cookie']![0]!, /^bw_refresh=;/, 'a refused session is removed');
});

test('password reset: same answer for everyone, one use per link, other sessions end', async () => {
  const t = await tenant();
  const c = cookie(await login(t.adminEmail));
  const forgot = (email: string) => request(app).post('/api/v1/auth/forgot-password').send({ email });
  assert.equal((await forgot('nobody@t.example')).status, 204);
  assert.equal((await forgot(t.adminEmail)).status, 204);
  assert.ok((await User.findOne({ email: t.adminEmail } as any).select('+resetTokenHash') as any).resetTokenHash);
  // The token only exists in the e-mail, so the test stores one it knows.
  const token = 'a'.repeat(64);
  await User.updateOne({ email: t.adminEmail } as any, { resetTokenHash: createHash('sha256').update(token).digest('hex') });
  const reset = (password: string) => request(app).post('/api/v1/auth/reset-password').send({ token, password });
  assert.equal((await reset('weak')).status, 422);
  assert.equal((await reset('Fresh-Girder-77')).status, 204);
  assert.equal((await reset('Fresh-Girder-78')).status, 400, 'the link works once');
  assert.equal((await login(t.adminEmail)).status, 401, 'old password');
  assert.equal((await login(t.adminEmail, 'Fresh-Girder-77')).status, 200);
  assert.equal((await request(app).post('/api/v1/auth/refresh').set('Cookie', c)).status, 401, 'signed out elsewhere');
});
