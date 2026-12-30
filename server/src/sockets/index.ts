import type { Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { logger } from '../config/logger';
import { Channel } from '../models';
import { visibleProjectIds } from '../services/access.service';
import { actorFor, verifyAccessToken } from '../services/auth.service';
import { idOf } from '../utils/helpers';
import { setIo } from './hub';

export function attachSockets(server: HttpServer, origins: string[]): Server {
  const io = new Server(server, { cors: { origin: origins, credentials: true }, path: '/socket.io' });
  io.use(async (socket, next) => {
    try {
      socket.data.actor = await actorFor(verifyAccessToken(String(socket.handshake.auth['token'] ?? '')), { companyId: socket.handshake.auth['companyId'] });
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });
  io.on('connection', async (socket) => {
    try {
      const { actor } = socket.data;
      const rooms = [`user:${actor.userId}`];
      // Scoped users only hear about their own projects.
      if (actor.scope === 'all') rooms.push(`company:${actor.companyId}`);
      else rooms.push(...((await visibleProjectIds(actor)) ?? []).map((p) => `project:${p}`));
      const channels = await Channel.find({ company: actor.companyId, 'members.user': actor.userId } as any).select('_id').lean();
      rooms.push(...channels.map((c: any) => `channel:${idOf(c)}`));
      await socket.join(rooms);
      socket.emit('ready');
    } catch (err) {
      logger.error({ err }, 'socket set-up failed');
      socket.disconnect(true);
    }
  });
  setIo(io);
  return io;
}
