import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hasPermission, isSuperset } from '../src/constants/permissions';
import { delayRisk } from '../src/services/analytics.service';
import { distanceMetres, wageFor } from '../src/services/attendance.service';
import { criticalPath } from '../src/services/schedule.service';
import { openApiDocument } from '../src/config/openapi';
import { registerResources } from '../src/resources/registry';

test('permission matching', () => {
  assert.ok(hasPermission(['*'], 'users:delete'));
  assert.ok(hasPermission(['tasks:*'], 'tasks:read'));
  assert.equal(hasPermission(['tasks:read'], 'tasks:update'), false);
  assert.equal(isSuperset(['tasks:*'], ['*']), false);
  assert.ok(isSuperset(['tasks:*'], ['tasks:read', 'tasks:*']));
  assert.ok(isSuperset(['inventory:read', 'inventory:create'], ['inventory:*']));
});
test('distance and wages', () => {
  assert.ok(Math.abs(distanceMetres(18.5, 73.8, 18.51, 73.8) - 1112) < 3);
  assert.equal(wageFor('present', 800, 2), 1100);
  assert.equal(wageFor('absent', 800, 2), 0);
});
test('delay risk grows with slippage and is explained', () => {
  const p = { startDate: new Date('2026-01-01'), endDate: new Date('2026-04-11'), status: 'active' };
  const now = new Date('2026-02-20');
  const good = delayRisk({ ...p, progress: 52 }, 0, 5, { budget: 100, actual: 50 }, now);
  const bad = delayRisk({ ...p, progress: 25 }, 4, 5, { budget: 100, actual: 60 }, now);
  assert.equal(good.level, 'low');
  assert.equal(good.delayDays, 0);
  assert.equal(bad.level, 'high');
  assert.equal(bad.delayDays, 100);
  assert.equal(bad.factors.length, 3);
});
test('critical path survives cyclic legacy data', () => {
  const x = (id: string, dependencies: string[]) => ({ id, start: new Date('2026-01-01'), end: new Date('2026-01-02'), dependencies });
  assert.equal(criticalPath([x('a', ['b']), x('b', ['a'])]).size, 2);
});
test('OpenAPI covers the API', () => {
  registerResources();
  const doc = openApiDocument();
  const operations = Object.values(doc.paths).reduce((n: number, p: any) => n + Object.keys(p).length, 0);
  assert.ok(operations > 300, `${operations} operations`);
  assert.equal(JSON.stringify((doc.components.schemas as any).users).includes('resetTokenHash'), false);
});
