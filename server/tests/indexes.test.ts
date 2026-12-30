import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import mongoose from 'mongoose';
import { start, stop } from './helpers';

before(start); after(stop);

test('every declared index can be built', async () => {
  for (const m of Object.values(mongoose.models)) {
    await m.createIndexes();
    assert.equal((await m.collection.indexes()).length, m.schema.indexes().length + 1, m.modelName);
  }
});
