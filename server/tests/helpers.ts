import { rmSync } from 'fs';
import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from '../src/app';
import { connectDatabase, disconnectDatabase } from '../src/config/database';
import { Role, User } from '../src/models';
import { createCompany } from '../src/services/company.service';
import { actorFor, signAccessToken } from '../src/services/auth.service';
import bcrypt from 'bcryptjs';

export const PASSWORD = 'Sturdy-Beam-42';
let hash: string;
export let app: ReturnType<typeof createApp>;

export async function start(): Promise<void> {
  mongoose.set('autoIndex', false); // built once, explicitly, below
  const uri = new URL(process.env['TEST_MONGODB_URI']!);
  uri.pathname = `/test_${process.pid}`;
  await connectDatabase(uri.toString());
  // Only unique indexes change behaviour; tests/indexes.test.ts builds and checks the complete set.
  for (const m of Object.values(mongoose.models)) await m.createCollection();
  const uniques = Object.values(mongoose.models).flatMap((m) => m.schema.indexes().filter(([, o]) => o?.unique).map(([k, o]) => ({ m, k, o })));
  await Promise.all(uniques.map(({ m, k, o }) => m.collection.createIndex(k as any, { unique: true, ...(o.partialFilterExpression ? { partialFilterExpression: o.partialFilterExpression } : {}) })));
  hash = await bcrypt.hash(PASSWORD, 4);
  app = createApp();
}
export async function stop(): Promise<void> {
  await mongoose.connection.dropDatabase();
  await disconnectDatabase();
  rmSync(process.env['UPLOAD_DIR']!, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

export interface Session { id: string; token: string; companyId: string; get: (p: string) => request.Test; post: (p: string, b?: object) => request.Test; patch: (p: string, b: object) => request.Test; put: (p: string, b: object) => request.Test; del: (p: string) => request.Test }
export function sessionFor(id: string, companyId: string): Session {
  const token = signAccessToken(id);
  const call = (m: 'get' | 'post' | 'patch' | 'put' | 'delete', p: string, b?: object) => { const r = request(app)[m](`/api/v1${p}`).set('Authorization', `Bearer ${token}`); return b ? r.send(b) : r; };
  return { id, token, companyId, get: (p) => call('get', p), post: (p, b) => call('post', p, b ?? {}), patch: (p, b) => call('patch', p, b), put: (p, b) => call('put', p, b), del: (p) => call('delete', p) };
}
let n = 0;
export async function tenant(name = `Tenant ${++n}`) {
  const c: any = await createCompany({ name, currency: 'INR', adminName: 'Admin', adminEmail: `admin${++n}@t.example`, adminPassword: PASSWORD });
  const admin: any = await User.findOne({ company: c._id });
  const user = async (role: string, extra: object = {}): Promise<Session> => {
    const r: any = await Role.findOne({ company: c._id, key: role });
    const u: any = await User.create({ company: c._id, name: role, email: `${role}${++n}@t.example`, password: hash, role: r._id, ...extra } as any);
    return sessionFor(String(u._id), String(c._id));
  };
  return { id: String(c._id), admin: sessionFor(String(admin._id), String(c._id)), adminEmail: admin.email as string, user };
}
export const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
export async function must(r: request.Test, status = 201): Promise<any> {
  const res = await r;
  if (res.status !== status) throw new Error(`Expected ${status}, got ${res.status}: ${JSON.stringify(res.body)}`);
  return res.body;
}
export async function project(admin: Session, manager: string, extra: object = {}) {
  const p = await must(admin.post('/projects', { name: 'Tower', type: 'residential', manager, startDate: day(-50), endDate: day(50), status: 'active', ...extra }));
  const site = await must(admin.post('/sites', { name: 'Site', project: p._id, latitude: 18.5, longitude: 73.8 }));
  return { p, site };
}
export { request, actorFor };
