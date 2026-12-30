import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../config/database';
import { env, isProd } from '../config/env';
import { Company, Notification } from '../models';
import { logger } from '../config/logger';
import { seedDemo } from './seed-data';

logger.level = 'warn';
const PASSWORD = process.env['SEED_PASSWORD'] ?? 'BuildWise@2026';

async function main(): Promise<void> {
  if (isProd) throw new Error('The demo seed must not run in production');
  await connectDatabase(env.MONGODB_URI);
  if (await Company.exists({})) {
    if (!process.argv.includes('--reset')) throw new Error('The database already has data. Use "npm run seed -- --reset" to erase it and start again.');
    await mongoose.connection.dropDatabase();
  }
  await Promise.all(Object.values(mongoose.models).map((m) => m.createCollection().then(() => m.syncIndexes())));
  const { emails } = await seedDemo(PASSWORD);
  // Loading history raises an alert for every record: leave only the latest few unread.
  for (const user of await Notification.distinct('user')) {
    const recent = await Notification.find({ user }).sort({ createdAt: -1 }).limit(5).select('_id').lean();
    await Notification.updateMany({ user, _id: { $nin: recent.map((n: any) => n._id) } }, { readAt: new Date() });
  }
  console.log(`Demo company loaded. Password for every account: ${PASSWORD}\n  ${emails.join('\n  ')}`);
}
main().then(disconnectDatabase).catch(async (err) => { console.error(err instanceof Error ? err.message : err, err?.errors ?? ''); await disconnectDatabase(); process.exit(1); });
