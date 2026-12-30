/** Starts one throwaway MongoDB and runs every suite in parallel, each in its own database. */
import { spawn } from 'child_process';
import { readdirSync } from 'fs';
import path from 'path';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

async function main(): Promise<void> {
  const only = process.argv.slice(2);
  const files = readdirSync(__dirname).filter((f) => f.endsWith('.test.ts') && (!only.length || only.some((o) => f.includes(o)))).map((f) => path.join('tests', f));
  const db = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  const child = spawn(process.execPath, ['--import', 'tsx', '--import', './tests/setup.ts', '--test', '--test-concurrency=4', ...files], { stdio: 'inherit', env: { ...process.env, TEST_MONGODB_URI: db.getUri() } });
  child.on('exit', (code) => void db.stop().finally(() => process.exit(code ?? 1)));
}
main().catch((err) => { console.error(err); process.exit(1); });
