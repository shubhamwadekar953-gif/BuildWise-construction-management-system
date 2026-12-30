import type { Server } from 'socket.io';

let io: Server | null = null;
export const setIo = (server: Server | null) => { io = server; };

/** Thin publisher so services never depend on the Socket.IO server directly. */
export const emitTo = (rooms: string | string[], event: string, payload: unknown): void => {
  if (io && rooms.length) io.to(rooms).emit(event, payload);
};
export const joinUserRoom = (userId: string, room: string) => io?.in(`user:${userId}`).socketsJoin(room);
export const dropUser = (userId: string) => io?.in(`user:${userId}`).disconnectSockets(true);

/** Tells open screens that a record changed. Carries identifiers only; clients refetch through the API. */
export function emitChange(companyId: string, projectId: string | undefined, resource: string, id: string, action: string): void {
  emitTo([`company:${companyId}`, ...(projectId ? [`project:${projectId}`] : [])], 'resource:changed', { resource, id, action, project: projectId });
}
