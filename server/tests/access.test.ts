import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { app, day, must, project, request, start, stop, tenant } from './helpers';

before(start); after(stop);
const PDF = Buffer.from('%PDF-1.4\n%test\n');
const uploadFile = (s: any, name = 'plan.pdf', data = PDF) => request(app).post('/api/v1/files').set('Authorization', `Bearer ${s.token}`).attach('file', data, name);

test('one company can never read, change or reference another company’s records', async () => {
  const [a, b] = [await tenant(), await tenant()];
  const { p } = await project(a.admin, a.admin.id);
  const other = await project(b.admin, b.admin.id);
  assert.equal((await b.admin.get(`/projects/${p._id}`)).status, 404);
  assert.equal((await b.admin.patch(`/projects/${p._id}`, { name: 'Hacked' })).status, 404);
  assert.equal((await b.admin.del(`/projects/${p._id}`)).status, 404);
  assert.equal((await b.admin.get('/projects')).body.total, 1);
  assert.equal((await b.admin.post('/tasks', { title: 'T', project: p._id })).status, 422);
  assert.equal((await b.admin.get(`/projects?company=${a.id}`)).status, 400);
  // The tenant cannot be chosen by the client.
  const t = await must(b.admin.post('/tasks', { title: 'T', project: other.p._id, company: a.id }));
  assert.equal(t.company, b.id);
  assert.equal((await request(app).get('/api/v1/projects').set('Authorization', `Bearer ${b.admin.token}`).set('X-Company-Id', a.id)).body.total, 1, 'tenant switch header is for platform operators only');
});

test('assigned roles only see their own projects', async () => {
  const t = await tenant();
  const [pm, pm2] = [await t.user('project_manager'), await t.user('project_manager')];
  const { p, site } = await project(t.admin, pm.id);
  const mine = await project(t.admin, pm2.id, { name: 'Other' });
  const task = await must(pm.post('/tasks', { title: 'T', project: p._id }));
  assert.equal((await pm2.get(`/tasks/${task._id}`)).status, 404);
  assert.equal((await pm2.get('/tasks')).body.total, 0);
  assert.equal((await pm2.get(`/projects/${p._id}/financials`)).status, 403);
  assert.equal((await pm2.post('/tasks', { title: 'T', project: p._id })).status, 403);
  assert.equal((await pm2.patch(`/projects/${mine.p._id}`, { manager: pm.id })).status, 403);
  assert.equal((await pm2.post('/stock-movements', { type: 'adjustment', material: p._id, site: site._id, quantity: 1 })).status >= 400, true);
  assert.equal((await pm.post('/daily-reports', { project: p._id, site: mine.site._id, date: day(0), workSummary: 'x' })).status, 403);
  assert.equal((await t.admin.post('/daily-reports', { project: p._id, site: mine.site._id, date: day(0), workSummary: 'x' })).status, 422, 'site must belong to the project');
});

test('client logins only reach their own shared records', async () => {
  const t = await tenant();
  const c1 = await must(t.admin.post('/clients', { name: 'C1' }));
  const c2 = await must(t.admin.post('/clients', { name: 'C2' }));
  const { p } = await project(t.admin, t.admin.id, { client: c1._id, estimatedCost: 500, contractValue: 900 });
  await project(t.admin, t.admin.id, { client: c2._id });
  const client = await t.user('client', { client: c1._id });
  const list = (await client.get('/projects')).body;
  assert.equal(list.total, 1);
  assert.equal('estimatedCost' in list.items[0], false);
  const inv = await must(t.admin.post('/invoices', { type: 'receivable', client: c1._id, project: p._id, issueDate: day(0), dueDate: day(30), items: [{ description: 'x', quantity: 1, rate: 100 }] }));
  assert.equal((await client.get('/invoices')).body.total, 0, 'drafts stay private');
  await must(t.admin.post(`/invoices/${inv._id}/transitions/issue`), 200);
  assert.equal((await client.get('/invoices/stats')).body.total, 1);
  for (const path of ['/suppliers', '/tasks', '/employees', '/lookups/users', '/insights', '/audit-logs', `/projects/${p._id}/history`, `/invoices/${inv._id}/comments`]) assert.equal((await client.get(path)).status, 403, path);

  const [internal, shared] = [(await uploadFile(t.admin)).body, (await uploadFile(t.admin)).body];
  const d1 = await must(t.admin.post('/documents', { title: 'Internal', project: p._id, file: internal._id }));
  await must(t.admin.post('/documents', { title: 'Shared', project: p._id, file: shared._id, visibility: 'client' }));
  assert.equal((await client.get('/documents')).body.total, 1);
  assert.equal((await client.get(`/documents/${d1._id}`)).status, 404);
  assert.equal((await client.get(`/files/${internal._id}`)).status, 404);
  assert.equal((await client.get(`/files/${shared._id}`)).status, 200);

  const complaint = await must(client.post('/complaints', { subject: 'Leak', project: p._id, description: 'x', client: c2._id }));
  assert.equal(complaint.client, c1._id, 'client is derived from the project');
  assert.equal((await client.get('/dashboard')).body.kind, 'client');
});

test('protected fields need their permission to be read or written', async () => {
  const t = await tenant();
  const pm = await t.user('project_manager');
  const e = await must(t.admin.post('/employees', { name: 'E', designation: 'D', joiningDate: day(-10), salary: 5000 }));
  const seen = (await pm.get(`/employees/${e._id}`)).body;
  assert.equal(seen.name, 'E');
  assert.equal('salary' in seen, false);
  assert.equal((await pm.get('/employees?sort=salary')).status, 400);
  await must(t.admin.patch(`/employees/${e._id}`, { salary: 6000 }), 200);
  assert.equal(JSON.stringify((await pm.get(`/employees/${e._id}/history`)).body).includes('6000'), false);
});

test('uploads are checked by content and only the uploader can claim them', async () => {
  const t = await tenant();
  const { p } = await project(t.admin, t.admin.id);
  assert.equal((await uploadFile(t.admin, 'evil.pdf', Buffer.from('<script>'))).status, 415);
  assert.equal((await uploadFile(t.admin, 'run.exe', Buffer.from('MZ'))).status, 415);
  const f = await uploadFile(t.admin, '../../etc/passwd.pdf');
  assert.equal(f.status, 201);
  assert.equal(f.body.name.includes('/'), false);
  assert.equal('storageKey' in f.body, false);
  const pm = await t.user('project_manager');
  await must(t.admin.patch(`/projects/${p._id}`, { team: [pm.id] }), 200);
  assert.equal((await pm.post('/documents', { title: 'x', project: p._id, file: f.body._id })).status, 409);
  const got = await t.admin.get(`/files/${f.body._id}`);
  assert.match(got.headers['content-disposition']!, /^attachment/);
  assert.equal(got.headers['x-content-type-options'], 'nosniff');
});

test('stale edits and deletes of referenced records are refused', async () => {
  const t = await tenant();
  const { p } = await project(t.admin, t.admin.id);
  const old = (await t.admin.get(`/projects/${p._id}`)).body;
  await must(t.admin.patch(`/projects/${p._id}`, { name: 'Renamed', _updatedAt: old.updatedAt }), 200);
  assert.equal((await t.admin.patch(`/projects/${p._id}`, { name: 'Again', _updatedAt: old.updatedAt })).status, 409);
  const del = await t.admin.del(`/projects/${p._id}`);
  assert.equal(del.status, 409);
  assert.match(del.body.message, /1 site/);
});

test('the role list for user forms only offers roles the caller may assign', async () => {
  const t = await tenant();
  const names = (await must(t.admin.get('/lookups/roles'), 200)).map((r: any) => r.label);
  assert.ok(names.includes('Site Engineer'));
  assert.ok(!names.includes('Super Admin'));
  assert.equal((await (await t.user('site_engineer')).get('/lookups/roles')).status, 403);
});
