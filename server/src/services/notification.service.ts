import { afterCommit } from '../config/database';
import { env } from '../config/env';
import { Company, Notification, User } from '../models';
import { emitTo } from '../sockets/hub';
import { sendMail } from './mail.service';

export interface NotifyInput {
  companyId: string;
  userIds: string[];
  title: string;
  body?: string;
  kind?: 'info' | 'approval' | 'alert' | 'reminder' | 'message';
  link?: string;
  /** Sends at most once per user for the same key. */
  dedupeKey?: string;
  email?: boolean;
}

export async function notify(input: NotifyInput): Promise<void> {
  const userIds = [...new Set(input.userIds.filter(Boolean).map(String))];
  if (!userIds.length) return;
  await afterCommit(async () => {
    const delivered: string[] = [];
    for (const user of userIds) {
      const doc = { company: input.companyId, user, title: input.title, body: input.body, kind: input.kind ?? 'info', link: input.link, dedupeKey: input.dedupeKey };
      try {
        const n = await Notification.create(doc as any);
        delivered.push(user);
        emitTo(`user:${user}`, 'notification', n);
      } catch (err: any) {
        if (err?.code !== 11000) throw err; // duplicate reminder, already delivered
      }
    }
    if (input.email && delivered.length) {
      const company = await Company.findById(input.companyId).select('settings').lean();
      if (company?.settings?.emailNotifications === false) return;
      const users = await User.find({ _id: { $in: delivered }, isActive: true, emailNotifications: true }).select('email').lean();
      for (const u of users) sendMail(u.email, input.title, input.body ?? input.title, input.link ? { url: `${env.APP_URL}${input.link}`, label: 'Open in BuildWise' } : undefined);
    }
  });
}
