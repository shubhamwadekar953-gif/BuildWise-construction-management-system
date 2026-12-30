import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { FileAsset, Material } from '../src/models';
import { removeAbandonedUploads } from '../src/services/file.service';
import { DAY } from '../src/utils/helpers';
import { app, day, must, project, request, start, stop, tenant } from './helpers';

before(start); after(stop);

test('selectors only name records the caller works with, and never reveal their content', async () => {
  const t = await tenant();
  const supervisor = await t.user('site_supervisor');
  await must(t.admin.post('/suppliers', { name: 'Hidden Steel', city: 'Pune' }));
  // Supervisors record stock, which points to a material; nothing they work with points to a quotation.
  assert.equal((await supervisor.get('/lookups/materials')).status, 200);
  assert.equal((await supervisor.get('/lookups/quotations')).status, 403);
  // Names are allowed, testing other fields is not.
  const manager = await t.user('project_manager');
  assert.equal((await manager.get('/lookups/users?search=adm')).status, 200);
  assert.equal((await manager.get('/lookups/users?email=admin@t.example')).status, 403);
  assert.equal((await t.admin.get('/lookups/suppliers?city=Pune')).body[0].label, 'Hidden Steel');
});

test('uploads that were never attached are cleaned up, attached files stay', async () => {
  const t = await tenant();
  const { p } = await project(t.admin, t.admin.id);
  const upload = async () => (await request(app).post('/api/v1/files').set('Authorization', `Bearer ${t.admin.token}`).attach('file', Buffer.from('%PDF-1.4 test'), 'plan.pdf')).body;
  const [kept, abandoned] = [await upload(), await upload()];
  await must(t.admin.post('/drawings', { title: 'Plan', drawingNumber: 'A-1', project: p._id, discipline: 'architectural', file: kept._id }));
  assert.equal(await removeAbandonedUploads(), 0, 'a form may still be open');
  assert.equal(await removeAbandonedUploads(new Date(Date.now() + 3 * DAY)), 1);
  assert.equal(await FileAsset.countDocuments({ _id: abandoned._id } as any), 0);
  assert.equal((await t.admin.get(`/files/${kept._id}`)).status, 200);
});

test('an export that cannot hold every record is refused instead of cut short', async () => {
  const t = await tenant();
  await Material.insertMany(Array.from({ length: 5001 }, (_, i) => ({ company: t.id, code: `M-${i}`, name: `Material ${i}`, unit: 'kg', category: i ? 'other' : 'cement' })), { ordered: false });
  const all = await t.admin.get('/materials/export?format=xlsx');
  assert.equal(all.status, 400);
  assert.match(all.body.message, /5,001 records/);
  assert.equal((await t.admin.get('/materials/export?format=xlsx&category=cement')).status, 200);
});

test('field problems are explained in plain words', async () => {
  const t = await tenant();
  const { p } = await project(t.admin, t.admin.id);
  const say = async (body: object) => (await t.admin.patch(`/projects/${p._id}`, body)).body.errors[0].message;
  assert.equal(await say({ postalCode: 'x'.repeat(21) }), 'Postal Code can have at most 20 characters');
  assert.equal(await say({ status: 'unknown', type: 'castle' }), 'Type is not one of the allowed values');
  const worker = await must(t.admin.post('/labour', { name: 'Ravi', trade: 'general', dailyWage: 500, project: p._id }));
  const site = (await t.admin.get(`/sites?project=${p._id}`)).body.items[0];
  const mark = () => t.admin.post('/attendance', { labour: worker._id, site: site._id, date: day(0), status: 'present' });
  await must(mark());
  const again = await mark();
  assert.equal(again.status, 409);
  assert.match(again.body.message, /labour/);
  assert.match(again.body.message, /date/);
});
