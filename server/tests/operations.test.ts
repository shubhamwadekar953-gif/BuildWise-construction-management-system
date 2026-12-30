import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { day, must, project, Session, start, stop, tenant } from './helpers';
import { Notification, Task } from '../src/models';
import { runReminders } from '../src/jobs/reminders';

before(start); after(stop);
const go = (s: Session, r: string, id: string, name: string, note?: string) => s.post(`/${r}/${id}/transitions/${name}`, { note });

test('awarding a quotation closes the tender, rejects rivals and drafts the work order', async () => {
  const t = await tenant();
  const { p } = await project(t.admin, t.admin.id);
  const [c1, c2] = [await must(t.admin.post('/contractors', { name: 'A' })), await must(t.admin.post('/contractors', { name: 'B' }))];
  const tender = await must(t.admin.post('/tenders', { title: 'Works', project: p._id, submissionDeadline: day(5), scope: 'All' }));
  const quote = (c: any) => must(t.admin.post('/quotations', { title: 'Offer', tender: tender._id, project: p._id, vendorType: 'contractor', contractor: c._id, validUntil: day(20), items: [{ description: 'Work', quantity: 1, rate: 500 }] }));
  const [q1, q2] = [await quote(c1), await quote(c2)];
  assert.equal((await go(t.admin, 'quotations', q1._id, 'submit')).status, 409, 'tender not published yet');
  await must(go(t.admin, 'tenders', tender._id, 'publish'), 200);
  for (const q of [q1, q2]) await must(go(t.admin, 'quotations', q._id, 'submit'), 200);
  await must(go(t.admin, 'quotations', q1._id, 'accept'), 200);
  assert.equal((await t.admin.get(`/tenders/${tender._id}`)).body.status, 'awarded');
  assert.equal((await t.admin.get(`/quotations/${q2._id}`)).body.status, 'rejected');
  const wo = (await t.admin.get('/work-orders')).body.items[0];
  assert.deepEqual([wo.total, wo.status, wo.contractor._id], [500, 'draft', c1._id]);
});

test('budgets, small-expense rule and project cost report agree', async () => {
  const t = await tenant();
  const { p } = await project(t.admin, t.admin.id);
  await must(t.admin.patch('/company', { settings: { expenseAutoApproveBelow: 1000 } }), 200);
  for (const amount of [10_000, 20_000]) {
    const b = await must(t.admin.post('/budgets', { name: 'B', project: p._id, contingencyPercent: 10, lines: [{ category: 'labour', amount }] }));
    await must(go(t.admin, 'budgets', b._id, 'submit'), 200);
    await must(go(t.admin, 'budgets', b._id, 'approve'), 200);
  }
  const expense = async (amount: number) => { const e = await must(t.admin.post('/expenses', { title: 'E', project: p._id, category: 'labour', date: day(0), amount })); return must(go(t.admin, 'expenses', e._id, 'submit'), 200); };
  assert.equal((await expense(999)).status, 'approved');
  assert.equal((await expense(1000)).status, 'pending_approval');
  const f = (await t.admin.get(`/projects/${p._id}/financials`)).body;
  assert.deepEqual([f.budget, f.actual, f.byCategory.labour], [22_000, 999, { budget: 20_000, actual: 999 }]);
  for (const format of ['xlsx', 'pdf']) {
    const r = await t.admin.get(`/reports/project-cost?format=${format}`).buffer(true).parse((res, cb) => { const c: Buffer[] = []; res.on('data', (x) => c.push(x)); res.on('end', () => cb(null, Buffer.concat(c))); });
    assert.equal((r.body as Buffer).toString('latin1', 0, 2), format === 'pdf' ? '%P' : 'PK');
  }
});

test('attendance: wages, geofence and one record per person per day', async () => {
  const t = await tenant();
  const eng = await t.user('site_engineer');
  const { site } = await project(t.admin, eng.id);
  const w = await must(t.admin.post('/labour', { name: 'W', dailyWage: 800, site: site._id }));
  const save = (status: string, overtimeHours = 0) => eng.post('/attendance/muster', { site: site._id, date: day(0), entries: [{ labour: w._id, status, overtimeHours }] });
  await must(save('present', 2), 200);
  assert.equal((await eng.get('/attendance')).body.items[0].wage, 1100);
  await must(save('half_day'), 200);
  const list = (await eng.get('/attendance')).body;
  assert.deepEqual([list.total, list.items[0].wage], [1, 400]);
  const clock = (latitude: number, direction = 'in') => eng.post('/attendance/clock', { site: site._id, latitude, longitude: 73.8, direction, date: day(0) });
  assert.equal((await clock(18.5)).status, 400, 'login not linked to an employee');
  await must(t.admin.post('/employees', { name: 'Eng', designation: 'D', joiningDate: day(-5), user: eng.id }));
  assert.equal((await must(clock(18.6), 200)).withinGeofence, false);
  assert.equal((await clock(18.5)).status, 409);
  assert.ok((await must(clock(18.5, 'out'), 200)).checkOut);
});

test('schedule rejects cycles and reports the critical path', async () => {
  const t = await tenant();
  const { p } = await project(t.admin, t.admin.id);
  const act = (name: string, s: number, e: number, dependencies: string[] = []) => must(t.admin.post('/schedule', { name, project: p._id, startDate: day(s), endDate: day(e), dependencies }));
  const a = await act('A', 0, 5); const b = await act('B', 6, 10, [a._id]); await act('C', 6, 7, [a._id]);
  assert.equal((await t.admin.patch(`/schedule/${a._id}`, { dependencies: [b._id] })).status, 422);
  const g = (await t.admin.get(`/schedule/gantt?project=${p._id}`)).body;
  assert.deepEqual(Object.fromEntries(g.map((x: any) => [x.name, x.slackDays])), { A: 0, B: 0, C: 3 });
});

test('approved daily reports drive progress; reminders are sent once', async () => {
  const t = await tenant();
  const [pm, eng] = [await t.user('project_manager'), await t.user('site_engineer')];
  const { p, site } = await project(t.admin, pm.id, { team: [eng.id] });
  const report = async (d: number, progress: number) => { const r = await must(eng.post('/daily-reports', { project: p._id, site: site._id, date: day(d), workSummary: 'x', progress })); await must(go(eng, 'daily-reports', r._id, 'submit'), 200); return r; };
  const [older, newer] = [await report(-2, 10), await report(-1, 20)];
  await must(go(pm, 'daily-reports', newer._id, 'approve'), 200);
  await must(go(pm, 'daily-reports', older._id, 'approve'), 200);
  assert.equal((await pm.get(`/projects/${p._id}`)).body.progress, 20);
  const task = await must(pm.post('/tasks', { title: 'Late', project: p._id, assignee: eng.id, dueDate: day(-1) }));
  await runReminders(); await runReminders();
  assert.equal(await Notification.countDocuments({ user: eng.id, kind: 'reminder' } as any), 1);
  assert.equal(await Task.countDocuments({ _id: task._id }), 1);
});
