import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import sharp from 'sharp';
import { day, must, project, request, app, Session, start, stop, tenant } from './helpers';

before(start); after(stop);
const picture = (width = 1200, color = '#336699') => sharp({ create: { width, height: 800, channels: 3, background: color } }).withExif({ IFD0: { Copyright: 'camera-owner' } }).jpeg().toBuffer();
const send = (s: Session, id: string, data: Buffer, name = 'a.jpg', fields: Record<string, string> = {}) => {
  let r = request(app).post(`/api/v1/projects/${id}/photos`).set('Authorization', `Bearer ${s.token}`);
  for (const [k, v] of Object.entries(fields)) r = r.field(k, v);
  return r.attach('file', data, name);
};

test('photos: upload, cover, access, sharing and removal', async () => {
  const t = await tenant(); const other = await tenant();
  const client = await must(t.admin.post('/clients', { name: 'Owner' }));
  const customer = await t.user('client', { client: client._id });
  const [pm, engineer, outsider] = [await t.user('project_manager'), await t.user('site_engineer'), await t.user('site_engineer')];
  const { p } = await project(t.admin, pm.id, { team: [engineer.id], client: client._id });

  const first = (await send(engineer, p._id, await picture(3000), 'a.jpg', { stage: 'foundation', caption: 'Raft', takenOn: day(-3) }));
  assert.equal(first.status, 201, JSON.stringify(first.body));
  assert.equal(first.body.width, 2000); assert.equal(first.body.imageKey, undefined);
  const id = first.body._id;
  assert.equal((await must(pm.get(`/projects/${p._id}`), 200)).coverPhoto, id, 'the first photo becomes the cover');

  // Stored copies are small, re-encoded and free of camera data.
  const thumb = await pm.get(`/photos/${id}/thumb`).buffer(true).parse((res, cb) => { const c: Buffer[] = []; res.on('data', (d) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); });
  assert.equal(thumb.headers['content-type'], 'image/webp');
  const meta = await sharp(thumb.body as Buffer).metadata();
  assert.equal(meta.width, 640); assert.equal(meta.exif, undefined);

  // The middle size is made on first use and read from storage afterwards.
  for (let i = 0; i < 2; i++) {
    const medium = await pm.get(`/photos/${id}/medium`).buffer(true).parse((res, cb) => { const c: Buffer[] = []; res.on('data', (d) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); });
    assert.equal(medium.status, 200); assert.equal((await sharp(medium.body as Buffer).metadata()).width, 1280);
  }
  // A browser that still has the picture gets no second copy, but only while the person may see it.
  const tag = thumb.headers['etag']!;
  assert.equal((await pm.get(`/photos/${id}/thumb`).set('If-None-Match', tag)).status, 304);
  for (const s of [other.admin, outsider]) assert.equal((await s.get(`/photos/${id}/thumb`).set('If-None-Match', tag)).status, 404);

  // Tenants, unassigned staff and clients
  for (const s of [other.admin, outsider]) { assert.equal((await s.get(`/photos/${id}/image`)).status, 404); assert.equal((await s.get('/photos')).body.total, 0); assert.notEqual((await send(s, p._id, await picture())).status, 201); }
  assert.equal((await customer.get('/photos')).body.total, 0); assert.equal((await customer.get(`/photos/${id}/thumb`)).status, 404);
  assert.equal((await send(customer, p._id, await picture())).status, 403);
  await must(pm.patch(`/photos/${id}`, { shared: true }), 200);
  const seen = (await customer.get('/photos')).body; assert.equal(seen.total, 1); assert.equal(seen.canAdd, false); assert.equal(seen.items[0].canManage, false);
  assert.equal((await customer.patch(`/photos/${id}`, { caption: 'x' })).status, 403);

  // Only project editors choose the cover; people manage their own uploads
  const second = (await send(pm, p._id, await picture(800, '#993333'), 'b.jpg', { stage: 'completed' })).body._id;
  assert.equal((await engineer.patch(`/photos/${id}`, { cover: true })).status, 403);
  assert.equal((await engineer.del(`/photos/${second}`)).status, 403);
  await must(pm.patch(`/photos/${second}`, { cover: true }), 200);
  const page = (await pm.get(`/photos?project=${p._id}`)).body;
  assert.deepEqual(page.items.map((x: any) => x.isCover), [true, false]); assert.deepEqual(page.stages, [{ stage: 'foundation', count: 1 }, { stage: 'completed', count: 1 }]);
  assert.equal((await pm.get(`/photos?stage=foundation`)).body.total, 1);
  assert.equal((await pm.patch(`/projects/${p._id}`, { coverPhoto: id })).body.coverPhoto, second, 'the cover cannot be set through the project form');
  assert.equal((await pm.del(`/photos/${second}`)).status, 204);
  assert.equal((await pm.get(`/projects/${p._id}`)).body.coverPhoto, id, 'the cover moves to a remaining photo');
  assert.equal((await engineer.del(`/photos/${id}`)).status, 204);
  assert.equal((await pm.get(`/photos/${id}/image`)).status, 404);
});

test('photos: files that are not pictures are refused', async () => {
  const t = await tenant(); const { p } = await project(t.admin, t.admin.id);
  assert.equal((await send(t.admin, p._id, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'a.jpg')).status, 415);
  assert.equal((await send(t.admin, p._id, Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(200)]), 'a.jpg')).status, 415);
  assert.equal((await send(t.admin, p._id, await picture(), 'a.jpg', { stage: 'nonsense' })).status, 422);
});

test('lists: grouped figures use visible fields only', async () => {
  const t = await tenant();
  await must(t.admin.post('/contractors', { name: 'A', trade: 'civil', licenseExpiry: day(-2) })); await must(t.admin.post('/contractors', { name: 'B', trade: 'civil', licenseExpiry: day(10) }));
  const s = (await t.admin.get('/contractors/stats?group=trade&due=licenseExpiry&trend=true')).body;
  assert.deepEqual(s.groups, [{ key: 'civil', count: 2, amount: 0 }]); assert.deepEqual(s.due, { passed: 1, in30: 1, in90: 0, later: 0 }); assert.equal(s.trend.length, 6); assert.equal(s.trend[5].count, 2);
  for (const bad of ['group=name', 'group=company', 'due=name', 'group=$where']) assert.equal((await t.admin.get(`/contractors/stats?${bad}`)).status, 400, bad);
  assert.equal((await t.admin.get('/users/stats?due=resetTokenExpires')).status, 400);
});

test('lists: finished work has no deadline any more', async () => {
  const t = await tenant();
  const p = await must(t.admin.post('/projects', { name: 'Tower', type: 'residential', manager: t.admin.id, startDate: day(-30), endDate: day(60) }));
  for (const status of ['todo', 'done']) await must(t.admin.post('/tasks', { title: status, project: p._id, status, dueDate: day(-3) }));
  assert.equal((await t.admin.get('/tasks/stats?due=dueDate')).body.due.passed, 1);
});

test('dashboard: project cards, delay count and approvals', async () => {
  const t = await tenant(); const pm = await t.user('project_manager');
  const { p, site } = await project(t.admin, pm.id, { progress: 10, contractValue: 500, city: 'Pune' });
  const s = await must(t.admin.post('/suppliers', { name: 'S' })); const m = await must(t.admin.post('/materials', { name: 'M', unit: 'bag' }));
  const po = await must(pm.post('/purchases', { supplier: s._id, project: p._id, site: site._id, expectedDate: day(3), items: [{ material: m._id, quantity: 1, rate: 10 }] }));
  await must(pm.post(`/purchases/${po._id}/transitions/submit`), 200);
  const d = (await t.admin.get('/dashboard')).body.data;
  assert.equal(d.totals.delayed, 1); assert.equal(d.totals.contractValue, 500); assert.equal(d.totals.approvals, 1); assert.equal(d.cards[0].name, 'Tower'); assert.equal(d.cards[0].manager.name, 'project_manager');
  assert.equal(d.attendance, null); assert.equal(d.totals.budgetUsed, null);
  assert.equal((await pm.get('/dashboard')).body.data.cards.length, 1);
});
