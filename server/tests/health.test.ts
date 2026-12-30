import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { databaseReady, disconnectDatabase } from '../src/config/database';
import { app, request, start } from './helpers';

before(start); after(disconnectDatabase);

test('requests carry an id that can be followed through the logs', async () => {
  const own = await request(app).get('/api/v1/health/live');
  assert.match(own.headers['x-request-id']!, /^[\w-]{8,64}$/);
  assert.equal((await request(app).get('/api/v1/health/live').set('X-Request-Id', 'abc-123-def')).headers['x-request-id'], 'abc-123-def');
  assert.notEqual((await request(app).get('/api/v1/health/live').set('X-Request-Id', 'bad id; x=1')).headers['x-request-id'], 'bad id; x=1');
});

test('answers may not be kept by shared caches between the browser and the API', async () => {
  assert.equal((await request(app).get('/api/v1/health')).headers['cache-control'], 'private, no-cache');
  assert.equal((await request(app).get('/api/v1/projects')).headers['cache-control'], 'private, no-cache');
});

test('an unreachable database takes the API out of service without calling for a restart', async () => {
  assert.deepEqual((await request(app).get('/api/v1/health/ready')).body, { status: 'ok', database: 'ok' });
  assert.equal((await request(app).get('/api/v1/health')).status, 200);
  await disconnectDatabase();
  assert.equal(await databaseReady(), false);
  assert.equal((await request(app).get('/api/v1/health/ready')).status, 503);
  assert.equal((await request(app).get('/api/v1/health/live')).status, 200);
});
