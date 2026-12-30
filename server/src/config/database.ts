import { AsyncLocalStorage } from 'async_hooks';
import mongoose from 'mongoose';
import { logger } from './logger';

// Every query issued inside connection.transaction() joins the session automatically.
mongoose.set('transactionAsyncLocalStorage', true);
mongoose.set('strictQuery', true);

let transactionsSupported = false;

export async function connectDatabase(uri: string): Promise<void> {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
  const hello = await mongoose.connection.db!.admin().command({ hello: 1 });
  transactionsSupported = Boolean(hello.setName || hello.msg === 'isdbgrid');
  if (!transactionsSupported) {
    logger.warn('MongoDB is a standalone server: multi-document transactions are disabled. Use a replica set in production.');
  }
}

/** Asks the server itself: the driver's connection state can lag behind an outage. */
export async function databaseReady(timeoutMs = 2000): Promise<boolean> {
  if (mongoose.connection.readyState !== 1) return false;
  let timer: NodeJS.Timeout | undefined;
  const expired = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), timeoutMs); });
  try {
    await Promise.race([mongoose.connection.db!.admin().ping(), expired]);
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export const disconnectDatabase = () => mongoose.disconnect();

type Callback = () => void | Promise<void>;
const txStore = new AsyncLocalStorage<{ after: Callback[] }>();

/**
 * Runs `fn` atomically. Nested calls join the outer transaction.
 * Operations inside must be sequential (MongoDB sessions do not allow parallel work).
 */
export async function inTransaction<T>(fn: () => Promise<T>): Promise<T> {
  if (txStore.getStore()) return fn();
  const ctx = { after: [] as Callback[] };
  const result = await txStore.run(ctx, async () => {
    if (!transactionsSupported) return fn();
    let value!: T;
    await mongoose.connection.transaction(async () => {
      ctx.after = []; // the driver may retry the callback
      value = await fn();
    });
    return value;
  });
  for (const cb of ctx.after) {
    try {
      await cb();
    } catch (err) {
      logger.error({ err }, 'after-commit callback failed');
    }
  }
  return result;
}

/** Defers side effects (sockets, e-mail) until the surrounding transaction commits. */
export async function afterCommit(cb: Callback): Promise<void> {
  const store = txStore.getStore();
  if (store) store.after.push(cb);
  else await cb();
}
