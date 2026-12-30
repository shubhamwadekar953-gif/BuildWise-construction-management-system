/** Embedded MongoDB replica set for development. Data persists in server/.data. */
import { existsSync, mkdirSync } from 'fs';
import path from 'path';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

const dbPath = path.resolve('.data/mongo');
const port = Number(process.env['DEV_DB_PORT'] ?? 27018);

async function main() {
  const fresh = !existsSync(dbPath);
  mkdirSync(dbPath, { recursive: true });
  const db = await MongoMemoryReplSet.create({
    replSet: { name: 'rs0', count: 1, storageEngine: 'wiredTiger' },
    instanceOpts: [{ port, dbPath, storageEngine: 'wiredTiger' }],
  });
  console.log(`MongoDB ready: mongodb://127.0.0.1:${port}/buildwise?replicaSet=rs0`);
  if (fresh) console.log('New database. Run "npm run seed" to load the demo company.');
  const stop = async () => { await db.stop({ doCleanup: false }); process.exit(0); };
  process.on('SIGINT', () => void stop());
  process.on('SIGTERM', () => void stop());
}
main().catch((err) => { console.error(err); process.exit(1); });
