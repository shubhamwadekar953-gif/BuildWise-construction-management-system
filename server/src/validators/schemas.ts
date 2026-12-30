import { z } from 'zod';
import { PHOTO_STAGES } from '../constants/enums';

const id = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
const date = z.coerce.date();

export const schemas = {
  login: z.object({ email: z.string().trim().toLowerCase().max(200), password: z.string().min(1).max(200) }),
  forgot: z.object({ email: z.string().trim().toLowerCase().max(200) }),
  reset: z.object({ token: z.string().length(64), password: z.string().max(200) }),
  changePassword: z.object({ currentPassword: z.string().min(1).max(200), newPassword: z.string().max(200) }),
  profile: z.object({ name: z.string().trim().min(1).max(120).optional(), phone: z.string().trim().max(20).optional(), jobTitle: z.string().trim().max(120).optional(), emailNotifications: z.boolean().optional() }),
  role: z.object({
    name: z.string().trim().min(2).max(80), description: z.string().trim().max(500).optional(), permissions: z.array(z.string().max(60)).max(400),
    scope: z.enum(['all', 'assigned', 'client']), dashboard: z.enum(['admin', 'project_manager', 'site_engineer', 'accountant', 'client']),
  }),
  company: z.object({
    name: z.string().trim().min(2).max(200), currency: z.string().regex(/^[A-Z]{3}$/).default('INR'),
    adminName: z.string().trim().min(2).max(120), adminEmail: z.string().trim().toLowerCase().email().max(200), adminPassword: z.string().max(200),
  }),
  receive: z.object({ items: z.array(z.object({ itemId: id, quantity: z.number().positive() })).min(1).max(200), reference: z.string().trim().max(120).optional() }),
  muster: z.object({
    site: id, date,
    entries: z.array(z.object({ labour: id.optional(), employee: id.optional(), status: z.enum(['present', 'absent', 'half_day', 'leave']), overtimeHours: z.number().min(0).max(16).optional(), remarks: z.string().max(500).optional() })
      .refine((e) => Boolean(e.labour) !== Boolean(e.employee), 'Each entry needs one person')).min(1).max(500),
  }),
  clock: z.object({ site: id, latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180), direction: z.enum(['in', 'out']), date }),
  version: z.object({ file: id, label: z.string().trim().min(1).max(10), note: z.string().trim().max(500).optional() }),
  photo: z.object({ stage: z.enum(PHOTO_STAGES as [string, ...string[]]).optional(), caption: z.string().trim().max(200).optional(), takenOn: date.optional(), shared: z.preprocess((v) => (v === 'true' ? true : v === 'false' ? false : v), z.boolean()).optional(), cover: z.literal(true).optional() }),
  comment: z.object({ body: z.string().trim().min(1).max(4000) }),
  channel: z.object({ name: z.string().trim().min(1).max(80), kind: z.enum(['group', 'direct']).default('group'), project: id.optional(), members: z.array(id).min(1).max(200) }),
  estimate: z.object({ type: z.enum(['residential', 'commercial', 'industrial', 'infrastructure', 'renovation']), builtUpArea: z.number().positive().max(1e7), contingencyPercent: z.number().min(0).max(50).default(10) }),
};
