import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import mongoose from 'mongoose';
import { resources } from '../src/resources/registry';
import { start, stop } from './helpers';

before(start); after(stop);

test('every declared index can be built', async () => {
  for (const m of Object.values(mongoose.models)) {
    await m.createIndexes();
    assert.equal((await m.collection.indexes()).length, m.schema.indexes().length + 1, m.modelName);
  }
});

/** Sorting in memory means reading every record of the company to show one page. */
test('lists read one page through an index instead of sorting every record', async () => {
  const company = new mongoose.Types.ObjectId();
  const stages = (plan: any): string[] => [plan.stage, ...[plan.inputStage, ...(plan.inputStages ?? [])].filter(Boolean).flatMap(stages)];
  for (const def of resources) {
    if (def.key === 'inventory') continue; // one balance per material and site, sorted by last change
    const sort = def.defaultSort ?? '-createdAt';
    const query = def.model.find({ $and: [{ company, isDeleted: false }] } as any).sort({ [sort.replace(/^-/, '')]: sort.startsWith('-') ? -1 : 1, _id: -1 }).limit(20);
    const { queryPlanner }: any = await query.explain('queryPlanner');
    assert.ok(!stages(queryPlanner.winningPlan).includes('SORT'), `${def.key} sorts by ${sort} in memory`);
  }
});
