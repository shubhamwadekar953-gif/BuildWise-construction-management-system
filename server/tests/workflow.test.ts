import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { day, must, project, Session, start, stop, tenant } from './helpers';
import { Notification } from '../src/models';

before(start); after(stop);
const go = (s: Session, r: string, id: string, name: string, note?: string) => s.post(`/${r}/${id}/transitions/${name}`, { note });

async function supply() {
  const t = await tenant();
  const [pm, eng] = [await t.user('project_manager'), await t.user('site_engineer')];
  const { p, site } = await project(t.admin, pm.id, { team: [eng.id] });
  const material = await must(t.admin.post('/materials', { name: 'Cement', unit: 'bag', standardRate: 100, reorderLevel: 20 }));
  const supplier = await must(t.admin.post('/suppliers', { name: 'S' }));
  const order = (quantity = 100, rate = 100) => ({ supplier: supplier._id, project: p._id, site: site._id, expectedDate: day(5), items: [{ material: material._id, description: 'Cement', quantity, rate, taxRate: 18, receivedQty: 999 }], total: 1, status: 'approved' });
  return { t, pm, eng, p, site, material, supplier, order };
}

test('purchase order: totals, approval, separation of duties, receipt and stock', async () => {
  const { t, pm, eng, site, material, order } = await supply();
  const po = await must(eng.post('/purchases', order()));
  assert.deepEqual([po.status, po.total, po.items[0].receivedQty], ['draft', 11800, 0], 'server ignores client totals and status');
  await must(go(eng, 'purchases', po._id, 'submit'), 200);
  assert.equal((await go(eng, 'purchases', po._id, 'approve')).status, 403);
  assert.equal((await eng.patch(`/purchases/${po._id}`, { notes: 'x' })).status, 409, 'locked while pending');
  assert.equal(await Notification.countDocuments({ user: pm.id, kind: 'approval' } as any), 1);
  assert.equal((await pm.get('/approvals')).body.length, 1);
  assert.equal((await go(pm, 'purchases', po._id, 'reject')).status, 422, 'reason required');
  await must(go(pm, 'purchases', po._id, 'approve'), 200);
  await must(go(pm, 'purchases', po._id, 'order'), 200);

  const itemId = po.items[0]._id;
  const receive = (quantity: number) => eng.post(`/purchases/${po._id}/receive`, { items: [{ itemId, quantity }] });
  assert.equal((await must(receive(60), 200)).status, 'partially_received');
  assert.equal((await receive(41)).status, 422, 'cannot over-receive');
  assert.equal((await must(receive(40), 200)).status, 'received');
  const stock = (await eng.get(`/inventory?material=${material._id}`)).body.items[0];
  assert.deepEqual([stock.quantity, stock.avgRate], [100, 100]);

  const own = await must(pm.post('/purchases', order()));
  await must(go(pm, 'purchases', own._id, 'submit'), 200);
  assert.equal((await go(pm, 'purchases', own._id, 'approve')).status, 403, 'no self-approval');

  const move = (body: object) => eng.post('/stock-movements', { material: material._id, site: site._id, ...body });
  assert.equal((await move({ type: 'consumption', quantity: 101 })).status, 409);
  assert.equal((await move({ type: 'consumption', quantity: -5 })).status, 422);
  await must(move({ type: 'receipt', quantity: 100, rate: 200 }));
  assert.equal((await eng.get(`/inventory?material=${material._id}`)).body.items[0].avgRate, 150, 'weighted average');
  await must(move({ type: 'consumption', quantity: 185 }));
  assert.equal(await Notification.countDocuments({ user: pm.id, kind: 'alert' } as any), 1, 'low stock alert');
  void t;
});

test('parallel stock issues can never drive the balance negative', async () => {
  const { eng, site, material } = await supply();
  const move = (type: string, quantity: number) => eng.post('/stock-movements', { material: material._id, site: site._id, type, quantity });
  await must(move('receipt', 10));
  const results = await Promise.all(Array.from({ length: 6 }, () => move('consumption', 4)));
  assert.equal(results.filter((r) => r.status === 201).length, 2);
  assert.equal((await eng.get('/inventory')).body.items[0].quantity, 2);
  assert.equal((await eng.get('/stock-movements?type=consumption')).body.total, 2, 'rejected movements leave no ledger entry');
});

test('invoice and payments keep the balance right, also under concurrency', async () => {
  const t = await tenant();
  const acc = await t.user('accountant');
  const client = await must(t.admin.post('/clients', { name: 'C' }));
  const { p } = await project(t.admin, t.admin.id, { client: client._id });
  const inv = await must(acc.post('/invoices', { type: 'receivable', client: client._id, project: p._id, issueDate: day(-40), dueDate: day(-10), items: [{ description: 'Bill', quantity: 3, rate: 33.33, taxRate: 18 }], paidAmount: 5000 }));
  assert.deepEqual([inv.subtotal, inv.taxTotal, inv.total, inv.balance], [99.99, 18, 117.99, 117.99]);
  const pay = (amount: number) => acc.post('/payments', { invoice: inv._id, amount, date: day(0), method: 'upi' });
  assert.equal((await pay(10)).status, 409, 'draft cannot be paid');
  await must(go(acc, 'invoices', inv._id, 'issue'), 200);
  assert.equal((await acc.patch(`/invoices/${inv._id}`, { notes: 'x' })).status, 409);
  assert.equal((await pay(118)).status, 422);
  const both = await Promise.all([pay(100), pay(100)]);
  assert.equal(both.filter((r) => r.status === 201).length, 1, 'no double payment');
  const first = both.find((r) => r.status === 201)!.body;
  await must(pay(17.99));
  assert.equal((await acc.get(`/invoices/${inv._id}`)).body.status, 'paid');
  await must(go(acc, 'payments', first._id, 'void', 'Bounced'), 200);
  const after = (await acc.get(`/invoices/${inv._id}`)).body;
  assert.deepEqual([after.status, after.balance], ['partially_paid', 100]);
  assert.equal((await acc.get('/dashboard')).body.data.totals.overdue, 100);
});

