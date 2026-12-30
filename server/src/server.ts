import { createServer } from 'http';
import { corsOrigins, createApp } from './app';
import { connectDatabase, disconnectDatabase } from './config/database';
import { env, isProd } from './config/env';
import { logger } from './config/logger';
import { startJobs } from './jobs/reminders';
import { attachSockets } from './sockets';

async function main(): Promise<void> {
  if (isProd && !env.COOKIE_SECURE) logger.warn('COOKIE_SECURE is false: login cookies are also sent over plain HTTP');
  await connectDatabase(env.MONGODB_URI);
  const server = createServer(createApp());
  const io = attachSockets(server, corsOrigins);
  const jobs = env.ENABLE_JOBS ? startJobs() : null;
  server.listen(env.PORT, () => logger.info(`BuildWise API ready on http://localhost:${env.PORT}/api/v1 (docs at /api/docs)`));

  let stopping = false;
  const stop = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    logger.info({ signal }, 'shutting down');
    setTimeout(() => process.exit(1), 10_000).unref();
    void jobs?.stop();
    await io.close(); // also closes the HTTP server
    await disconnectDatabase();
    process.exit(0);
  };
  process.on('SIGTERM', () => void stop('SIGTERM'));
  process.on('SIGINT', () => void stop('SIGINT'));
}

main().catch((err) => {
  logger.fatal({ err }, 'start-up failed');
  process.exit(1);
});
