import type { Actor } from '../interfaces';
import { Channel, Message, User } from '../models';
import { emitTo, joinUserRoom } from '../sockets/hub';
import { badRequest, notFound } from '../utils/errors';
import { idOf } from '../utils/helpers';
import { assertProjectAccess, usersWithPermission } from './access.service';

async function memberChannel(actor: Actor, id: string) {
  const channel = await Channel.findOne({ _id: id, company: actor.companyId, 'members.user': actor.userId } as any);
  if (!channel) throw notFound('Conversation not found');
  return channel;
}

export async function listChannels(actor: Actor) {
  const channels: any[] = await Channel.find({ company: actor.companyId, 'members.user': actor.userId } as any).populate('members.user', 'name jobTitle').populate('project', 'name').sort({ lastMessageAt: -1 }).limit(100).lean();
  return Promise.all(channels.map(async (c) => {
    const me = c.members.find((m: any) => idOf(m.user) === actor.userId);
    const other = c.kind === 'direct' ? c.members.find((m: any) => idOf(m.user) !== actor.userId) : null;
    return { ...c, name: other?.user?.name ?? c.name, unread: await Message.countDocuments({ channel: c._id, createdAt: { $gt: me.lastReadAt }, author: { $ne: actor.userId } } as any) };
  }));
}

export async function createChannel(actor: Actor, input: { name: string; kind: string; project?: string; members: string[] }) {
  if (input.project) await assertProjectAccess(actor, input.project);
  const members = [...new Set([actor.userId, ...input.members])];
  const allowed = new Set(await usersWithPermission(actor.companyId, 'communication:read'));
  if (members.some((m) => m !== actor.userId && !allowed.has(m))) throw badRequest('One of the selected people cannot use messaging');
  if (input.kind === 'direct') {
    if (members.length !== 2) throw badRequest('A direct conversation needs exactly one other person');
    const existing = await Channel.findOne({ company: actor.companyId, kind: 'direct', 'members.user': { $all: members } } as any);
    if (existing) return existing;
  }
  const channel: any = await Channel.create({ company: actor.companyId, ...input, members: members.map((user) => ({ user })), createdBy: actor.userId } as any);
  for (const m of members) joinUserRoom(m, `channel:${idOf(channel)}`);
  emitTo(members.map((m) => `user:${m}`), 'channel:created', { _id: channel._id });
  return channel;
}

export async function listMessages(actor: Actor, id: string, before?: string) {
  await memberChannel(actor, id);
  const cursor = before ? new Date(before) : null;
  if (cursor && Number.isNaN(cursor.getTime())) throw badRequest('Invalid cursor');
  const rows = await Message.find({ channel: id, ...(cursor ? { createdAt: { $lt: cursor } } : {}) } as any).populate('author', 'name').sort({ createdAt: -1 }).limit(50).lean();
  return rows.reverse();
}

export async function sendMessage(actor: Actor, id: string, body: string) {
  const channel = await memberChannel(actor, id);
  const m: any = await Message.create({ company: actor.companyId, channel: id, author: actor.userId, body } as any);
  await Channel.updateOne({ _id: channel._id }, { lastMessageAt: m.createdAt, lastMessage: body.slice(0, 120) });
  const payload = { ...m.toObject(), author: { _id: actor.userId, name: actor.name } };
  emitTo(`channel:${id}`, 'message', payload);
  return payload;
}

export const markRead = async (actor: Actor, id: string) => {
  await memberChannel(actor, id);
  await Channel.updateOne({ _id: id, 'members.user': actor.userId } as any, { $set: { 'members.$.lastReadAt': new Date() } });
};

/** People the caller can start a conversation with. */
export async function contacts(actor: Actor) {
  const ids = (await usersWithPermission(actor.companyId, 'communication:read')).filter((i) => i !== actor.userId);
  return User.find({ _id: { $in: ids } } as any).select('name jobTitle').sort({ name: 1 }).lean();
}
